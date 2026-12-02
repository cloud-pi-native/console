# E2E suites

Deux tours : Vitest `*.e2e-spec.ts` (ce fichier) et Playwright
(`playwright/`) — UI de bout en bout, détaillé dans le corps de
`cpn-dev`, section Verify.

## When to use

Vitest e2e-spec = contrat backend (Prisma/Keycloak réels). Playwright
= parcours UI complet ; voir `cpn-dev` Verify et
`playwright/README.md`.

- A `*.e2e-spec.ts` in `<app>/test/` needs to run locally (they are
  skipped without `E2E=1`).
- A new e2e spec must follow the house shape (real Prisma/Keycloak,
  `beforeAll` seeding, named timeouts from `./constants`).

`<app>` = `apps/backend` on the current checkout, `apps/server-nestjs` on
older ones. The 16+ specs in `<app>/test/*.e2e-spec.ts` are
`describe.runIf(process.env.E2E)`-gated and hit **real Postgres +
Keycloak** (never run in CI). Only GitLab/vault-facing clients get
stubbed when the test doesn't target them. Unit tests stay in `src/`,
gated e2e in `test/` (an earlier merge of observability e2e into a
`src/` service spec was reverted — keep the split).

## Runbook

1. **Docker**: Rancher Desktop (`DOCKER_HOST=~/.rd/docker.sock`). Launch
   `open -a 'Rancher Desktop'`, poll `docker info` until stable (~1–2
   min). First pull after VM start may i/o-timeout — retry once before
   diagnosing.
2. **Stack** (from the main `console` checkout, which holds `.env`/realm):
   `docker compose -f docker/docker-compose.dev.yml up -d keycloak
   postgres` → wait for both `healthy`.
3. **DB**: from `<app>`: `env -u PRISMA_QUERY_ENGINE_LIBRARY pnpm exec
   prisma migrate deploy`. Fresh volume = no stage rows until this runs.
   Fresh worktree additionally needs `pnpm exec prisma generate` before
   any spec (PrismaClient throws "did not initialize yet" otherwise;
   `migrate deploy` alone does not generate), and the workspace packages
   built: `pnpm --filter @cpn-console/shared --filter @cpn-console/logger
   run build` before `tsc`/`nest build` resolves `@cpn-console/*`.
4. **Env file**: workspaces lack `.env` (gitignored) — copy from the main
   checkout (`<app>/.env`), then `direnv allow` (a fresh workspace
   rejects the copied `.env`; the vitest run then only sees exported
   vars). Schema validation requires `VAULT_URL`/`VAULT_TOKEN`/
   `GITLAB_URL`/`GITLAB_TOKEN`/`PROJECTS_ROOT_DIR` even when the features
   are off; dummy values suffice. For specs whose services are NOT local
   (vault/harbor/gitlab/sonar/nexus/argocd), export dummies too or the
   files fail at collection — exact names:
   ```sh
   grep -rhoE "(VAULT|GITLAB|HARBOR|SONAR|NEXUS|ARGOCD)_[A-Z_]+" \
     src/config/
   ```
   (NOT `SONARQUBE_TOKEN` — it is `SONAR_API_TOKEN`; nexus wants
   `NEXUS_ADMIN`/`NEXUS_ADMIN_PASSWORD`). Those specs then still fail on
   real HTTP calls — that residual failure set is IDENTICAL on main;
   diff the sorted `^ FAIL` lines branch-vs-main to prove zero
   regressions instead of chasing them.
5. **Run**: `env -u PRISMA_QUERY_ENGINE_LIBRARY E2E=1 pnpm exec vitest
   run test/<name>.e2e-spec.ts`

Alternative real-DB path (docker daemon down): kubectl port-forward to
the integ cluster —
`kubectl port-forward svc/pg-cluster-console-rw 5432:5432 -n dso-console`
(secret `pg-cluster-console-app`, key `password`), run with:

```sh
DB_URL="postgresql://dso:<pw>@localhost:5432/dso-console-db\
?schema=public&sslmode=disable"
```

Port-forward bypasses netpol — kill it after.

## HTTP-level e2e specs

House e2e specs drive services via DI. **HTTP admin specs must not mock**
(operator rule): use the real `UserGuard` chain — seed an `AdminToken`
(`user.create` nested `adminTokens.create`, `hash = sha256(tokenValue)`,
`permissions` as BigInt bit string, e.g. roles `0b10010`, admin tokens
`0b110000000000000000`) and send the raw token in the `x-dso-token`
header. No `.overrideGuard(UserGuard)` in e2e specs. This policy caught a
real bug a mocked spec hid: `makeAdminTokenSelect` was missing
`owner.id`/`permissions` — every admin-token request 500'd in
`updateLastUse`.

To test HTTP routes/guards without supertest (not a dependency), use
`createNestApplication<NestFastifyApplication>(new FastifyAdapter(), …)`
+ `app.init()` +
`app.getHttpAdapter().getInstance().ready()`, then
`app.inject({ method, url })`. `createNestApplication` without an
adapter defaults to Express — `inject()` silently probes the wrong
server. Unauthed requests fail fast in `AuthService` (both providers
return undefined without `x-dso-token`/`Authorization`) → 401 before any
DB/Keycloak round-trip, so `expect 401, never 404` proves a route is
registered with guards armed. Do NOT import `LoggerModule`
(nestjs-pino request logging spams the output; nothing under test
injects pino tokens). Silence the Fastify logger with a
`FastifyAdapter` subclass passing `logger: false` (Nest's own
`logger: false` app option does not cover request logs).

Reference spec: `<app>/test/admin-role.e2e-spec.ts`.

Env precedence trap: `ConfigModule` envFilePath is `[.env, .env.integ]` —
dotenv applies files in order so EARLIER files win; `.env`'s localhost
`KEYCLOAK_DOMAIN`/`DB_URL` override `.env.integ` unless passed
explicitly. Known environmental failure: Keycloak admin `invalid_grant`
(`.env.integ` dsoadmin password stale) fails `project-services`
identically on main — diff `^ FAIL` lines branch-vs-main to prove zero
regressions. `RoleNameSchema` caps names at 30 chars — faker role names
must be short. Vitest afterAll that references `undefined` vars from a
failed beforeAll masks the real error; guard cleanup with
`if (roleId)`.

## External-service contract regressions

When covering a provider rejection of our request shape, drift the
remote state with the provider's canonical request — the qualified or
full identifier its read endpoint returns, not the short create-time
form — emit the re-sync, then assert both the converged remote value and
that no token or secret was rotated. A mock of our own client cannot
catch a request-shape violation; only the real provider can.

A gated spec that cannot run locally still earns a load check: run it
without `E2E=1` and confirm it is collected and skipped, then report it
as unverified, never as passing.

## Traps

- `PRISMA_QUERY_ENGINE_LIBRARY=console` (org `.envrc`/nix devshell)
  makes Prisma `require('console')` →
  `PrismaClientInitializationError: Unable to require('console')`.
  Always `env -u`. This caused the chronic `plugin.module.spec.ts`
  failure, not a stale build.
- Select the node version the workspace pins before
  `pnpm exec vitest`/`tsc`. An engine mismatch can make pnpm abort on a
  modules purge in a non-TTY run; put the pinned node on PATH and set
  `CI=true` so the purge is non-interactive.
- Stages are seeded `dev|staging|integration|prod` only — `hprod` is a
  bucket name, not a stage; hors-prod = any stage not named `prod`.
- ObservabilityService throws if the project root Keycloak group
  (`/<slug>`) doesn't exist; KeycloakService creates it on upsert and
  deletes it on `project.delete`.
- `deleteMany` with an unassigned id (undefined) in a filter matches
  **all rows** — guard every cleanup with the concrete id;
  `ProjectRole`/`Repository` FKs to Project do **not** cascade, so
  cleanups must delete them first or the project delete silently fails.
- Vault fetch errors in logs are normal: no local vault; they only mark
  the vault plugin result failed.

## Verification hygiene

After a run: zero `test-project-%` rows in Project; Stage count
unchanged; no stray `test-project-%` Keycloak groups (kcadm via
`docker exec dso-console_keycloak /opt/keycloak/bin/kcadm.sh`,
master/admin/admin).

