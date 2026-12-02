---
name: cpn-console-db-migrations
description: Use when authoring or validating console Prisma migrations.
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Console DB migrations

## Layout (non-standard)

Check the app directory before assuming a layout: `ls apps` — the current
checkout carries `apps/backend`, older ones `apps/server-nestjs` (schema
and migrations then under `src/prisma/` too). `<app>` below is whichever
exists. Prisma config is `<app>/prisma.config.ts`; paths differ from the
Prisma default:

- Schema: `<app>/src/prisma/schema/*.prisma` (multi-file: `project.prisma`,
  `user.prisma`, `admin.prisma`, `token.prisma`, `topography.prisma` +
  `schema.prisma` root). `ProjectRole` lives in `project.prisma` — grep
  the multi-file schema, don't assume a single `schema.prisma`.
- Migrations: `<app>/src/prisma/migrations/<timestamp>_<name>/migration.sql`.
- Commands (from `<app>`): `pnpm run db:generate`,
  `pnpm exec prisma migrate deploy` (validation), `db:migrate` =
  `migrate dev --name dso` (creates dirs).

## Authoring rules (from precedent)

Read the nearest precedent migration before writing. Known-good patterns:

- `20260330122500_migrate_project_system_roles_type_system_managed` —
  regex UPDATE backfill.
- `20260226140001_add_tout_le_monde` — fixed-UUID INSERT with
  `ON CONFLICT (id) DO UPDATE` (idempotent seed).
- `20260127164002_add_type_to_roles` — column add + name-based UPDATE.
- `20260907170000_backfill_project_roles` — anti-join INSERT
  (`WHERE NOT EXISTS (SELECT 1 ...)`) mirroring TS seed logic.
- `20260908155700_add_security_role` — anti-join INSERT adding a NEW
  system role ('Sécurité') to every existing project that lacks it;
  per-project columns derived inline via `FROM "Project" p` +
  `'/' || p."slug" || ...`.

Conventions:

- Data backfill must be **idempotent**: anti-join on the target
  condition, or `ON CONFLICT DO UPDATE`. `migrate deploy` re-runs
  nothing, but a failed mid-migration retry must not duplicate rows.
- Inline a comment mapping each magic permission integer to its bitmask
  name. PostgreSQL `gen_random_uuid()` is available for UUID PKs.
- Role rows reference `projectId`; inserts only, no deletes, unless the
  ticket explicitly says so.
- Migration dirs are timestamp-named: use current UTC
  `date +%Y%m%d%H%M%S`, not a guessed future date.
- **Prisma sums the whole migration file.** Once a migration has been
  deployed anywhere, editing its text — even a comment — makes
  `migrate deploy` reject it as modified. Fix wording in a follow-up
  migration, or in the commit/PR body; never rewrite a shipped file.

## Project role seed facts

Source of truth: `packages/shared/src/utils/permissions.ts`
(`PROJECT_PERMS = 1n << n`). Recompute the integers from that file per
session — never trust a cached table, and never do mental arithmetic
(a shipped backfill once had DevOps = 922 instead of 984: two errors —
dropped `SEE_SECRETS`=64, wrongly included `MANAGE`=2 — plausible
because the wrong value sits next to correct ones). The TS seeding lives
in `project.utils.ts` (`generateProjectCreateInput`):
`<app>/src/modules/core/project/` on `apps/backend`,
`<app>/src/modules/project/` on `apps/server-nestjs` — backfills must
mirror it exactly.

| Role | Permissions value | Bits | oidcGroup suffix | position |
| --- | --- | --- | --- | --- |
| Administrateur | 2 | MANAGE | /console/admin | 0 |
| DevOps | 984 | MANAGE_ENVIRONMENTS\|MANAGE_REPOSITORIES\|REPLAY_HOOKS\|SEE_SECRETS\|LIST_ENVIRONMENTS\|LIST_REPOSITORIES | /console/devops | 1 |
| Développeur | 784 | MANAGE_REPOSITORIES\|LIST_ENVIRONMENTS\|LIST_REPOSITORIES | /console/developer | 2 |
| Lecture seule | 768 | LIST_ENVIRONMENTS\|LIST_REPOSITORIES | /console/readonly | 3 |
| Sécurité | 832 | SEE_SECRETS\|LIST_ENVIRONMENTS\|LIST_REPOSITORIES | /console/security | 4 |

`oidcGroup` full value = `/<project.slug><suffix>`; role `type` =
`'system:managed'`. When a review fixes a constant, sweep the commit
description AND the PR body for the stale value — parity (commit =
source of truth, PR restates it) replicates the error into both.

## Validation recipe (throwaway Postgres)

Two ways to get the engine; prefer Nix — no daemon, and it is the path
that has been driven end to end. Either way run from a scratch dir
(never inside the repo) and tear the cluster down at the end.

- **Nix, no daemon:** `nix-shell -p postgresql --run 'initdb -D ./data
  -U mig --auth=trust'`, then `pg_ctl -D ./data -l pg.log -o "-p 55432"
  start`. The binaries live in the store path the shell resolved (find
  it with `command -v pg_ctl` inside the shell, or
  `ls -d /nix/store/*-postgresql-*/bin`); every later `pg_ctl`/`psql`/
  `createdb` needs that path — record it once.
  `createdb -h 127.0.0.1 -p 55432 -U mig <db>`.
- **Docker:** `open -ga "Rancher Desktop"`, poll
  `docker info --format '{{.ServerVersion}}'` (~90s cold), then
  `docker run -d --name cpn-backfill-pg -e POSTGRES_USER=admin -e
  POSTGRES_PASSWORD=admin -e POSTGRES_DB=console-test -p 5433:5432
  postgres:16`. Rancher Desktop can hang mid-boot (`docker info` empty
  for 4+ min) — that is the signal to switch to Nix.

Apply the migration history with Prisma rather than a psql loop, so the
`_prisma_migrations` ledger matches production: from `<app>`,
`DOCKER=true env -u PRISMA_QUERY_ENGINE_LIBRARY DB_URL=<url> prisma
migrate deploy`. Create TWO databases in the cluster — one per spec or
probe that will mutate data — and keep the psql shape
`-h 127.0.0.1 -p <port> -U mig -X -qAt -d <db>`: libpq takes no
`?schema=` (that suffix is Prisma `DB_URL` only) and a call without `-d`
has no database to query. Full-history replay without Prisma = plain
psql loop over `migrations/*/migration.sql`; raw `"Project"` INSERTs
must also set slug + hprod/prod cpu/gpu/memory (NOT NULL, no default).

Then, in order:

1. From `<app>` in the migration workspace: `pnpm install
   --prefer-offline`, then `env -u PRISMA_QUERY_ENGINE_LIBRARY pnpm run
   db:generate`. **The `env -u` is mandatory**: an outer direnv exports
   a `PRISMA_QUERY_ENGINE_LIBRARY` pointing at a nix-store path that
   does not resolve from a fresh jj workspace; every prisma command
   fails with "Env var PRISMA_QUERY_ENGINE_LIBRARY is provided but
   provided path … can't be resolved" until it is unset.
2. `DB_URL=postgresql://<user>:<pw>@<host>:<port>/<db>?schema=public`
   (trust auth takes any password). Pass it inline per command rather
   than editing a tracked `.env`.
3. `env -u PRISMA_QUERY_ENGINE_LIBRARY DB_URL=<url> pnpm exec prisma
   migrate deploy` — applies the whole chain including the new
   migration. (DB write: run only after user approval in interactive
   sessions.)
4. Seed contradictory data through the app's Prisma client (a throwaway
   script inside `<app>`) and assert: roleless projects get exactly N
   roles; projects with roles unchanged; re-running the migration SQL is
   a no-op. Raw INSERTs into `"User"`/`"Project"` must supply
   `"createdAt"` and `"updatedAt"` explicitly: Prisma
   `@default(now())`/`@updatedAt` exist only at the client level — the
   columns have NO SQL-side default (NOT NULL violation on seed), and a
   raw `updatedAt` left to the ORM silently defaults to the epoch.
5. Destroy the engine: `pg_ctl -D ./data stop` then
   `rm -rf <scratch cluster dir>` (Nix), or
   `docker rm -f cpn-backfill-pg` (Docker). Do this last and completely
   — a Postgres left listening on the scratch port survives the session.

## Pitfalls

- **Derived numeric constants (bitmasks, sizes, ports): compute with a
  tool, never mental arithmetic.** Re-derive every integer from
  `permissions.ts` before authoring, and re-derive again independently
  during review against what the diff actually ships.
- **`gh api repos/... --jq .viewerPermission` can return EMPTY** (key
  absent from the REST payload for this org/token) — a silent empty
  result is not "no access". Probe `--jq .permissions.push` instead
  (`true` = can push).
- **First push of a NEW bookmark can silently no-op.** Pushing a
  non-existent local bookmark prints "Warning: No matching bookmarks" +
  "Nothing changed." and exits 0 — confirm the bookmark exists
  (`jj bookmark create <name> -r @`) before blaming the push. After a
  real push do NOT verify with `git ls-remote`: it can return EMPTY
  (rc=0) for a ref that EXISTS — "empty = not landed" is unreliable in
  both directions. Authoritative check:
  `gh api repos/<org>/<repo>/branches/<branch> --jq .commit.sha`.
- **`jj squash` with no `-m` launches `hx`** (hardcoded editor). Folding
  a WC fix into its already-described migration commit: `touch` the file
  first (jj snapshot lag), then `jj squash -u`
  (`--use-destination-message`) — keeps the parent description, never
  opens an editor. Description corrections: `jj describe -r <rev> -m`.
- **Comment review is blind to `*.sql`.** A zero-comment pass that scans
  `.ts`/`.vue` leaves SQL comments standing, and a reviewer reads them
  as claims about behaviour. Put `.sql` in the pass's path list and
  check every comment there against the code it describes — a comment
  stating a guarantee the code does not give is a defect even when the
  SQL is right.

## See also

- `cpn-console-architecture` — the permission bitmasks and role
  semantics these integers encode.
