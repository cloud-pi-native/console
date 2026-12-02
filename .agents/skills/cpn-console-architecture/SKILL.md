---
name: cpn-console-architecture
description: Use when reviewing or editing console permissions or roles.
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Console architecture facts

Durable facts about `cloud-pi-native/console` that permission reviews and
implementations keep needing. Workflow lives in `cpn-dev`; PR review
procedure in `cpn-review`.

## Permission system (`packages/shared/src/utils/permissions.ts`)

- BigInt bitmasks: `PROJECT_PERMS` (GUEST=bit0 … LIST_DEPLOYMENTS=bit13),
  `ADMIN_PERMS` (LIST=bit0, MANAGE=bit1 … LIST_ADMIN_TOKEN=bit17).
- `AdminAuthorized.X` checks `X | MANAGE` for the Manage-family and
  `X | <sibling-manage> | LIST | MANAGE` for the List-family — the global
  `LIST`/`MANAGE` bits pass every scoped check.
- `ProjectAuthorized.X` = admin fall-through OR project bitmask (e.g.
  ListEnvironments = admin ListProjects OR
  `LIST|MANAGE_ENVIRONMENTS|MANAGE`). Project `Manage` = admin MANAGE or
  project MANAGE bit. Never downcast masks to Number (53-bit overflow).

## NestJS route guarding

- Pattern: `@UseGuards(UserGuard)` + `@RequireAdminPermission('X')` for
  admin routes; `@UseGuards(ProjectGuard)` at class level +
  `@RequireProjectPermission('Y')` per route for project routes. Both
  decorators may stack (admin OR project member passes).
- Unguarded on purpose: `admin-role` list (legacy-client TODO),
  `healthz`, `version`. The `system-settings` controller
  (`api/v1/system/settings` GET+POST) carried NO guard as of 2026-09; it
  now runs `UserGuard` + `RequireAdminPermission('ManageSystem')` —
  re-check the live tree before flagging any unguarded route.
- `log` controller: system admins (`ListSystem`) query anything; others
  need a `projectId` they hold project permissions on, and get
  `clean: true`.

## Owner → highest-tier attribution (external-service modules)

The project owner implicitly holds the project admin role; every
external-service module must grant it the highest tier, mostly via the
`/{slug}/console/admin` OIDC group:

| Module | Mechanism |
| --- | --- |
| gitlab | explicit: `addMissingOwnerMember` → `AccessLevel.OWNER` |
| keycloak | `ensureRoleGroupMembers` must add owner to `/{slug}/console/admin` |
| vault | `/console/admin` OIDC alias → app-admin policy (`ensureIdentityGroup`) |
| sonarqube | `rolePaths.admin` → `PROJECT_ADMIN_PERMISSIONS` (`admin`, `scan`, `user`, `codeviewer`, `issueadmin`, `securityhotspotadmin`) |
| nexus | write group suffixes `/console/admin,/console/devops` → full privileges |
| registry (Harbor) | `/console/admin` → `HARBOR_ROLE_DEVELOPER`; `HARBOR_ROLE_MAINTAINER` defined but never mapped (dead constant) |
| argocd | single-value suffix as plugin config `projectOwnerGroupPathSuffix`, rendered as `environment.projectOwnerGroup` in the deployment values (no suffix list); the dso-env chart binds it to the `project-admin` AppProject role (helm-charts PR #317, chart 1.9.6) — pre-#317 the owner group was simply never referenced |

Pitfalls:

- Services are group-based: a Keycloak group-sync gap (owner missing from
  the admin OIDC group) silently breaks downstream access (SonarQube,
  Vault). When one service's owner attribution is wrong, sweep all seven
  (gitlab/nexus/registry/sonarqube/vault suffix-list + argocd
  single-value; sweep bookmark precedent `fix/owner-group-binding`).
- Owner and member are **mutually exclusive states** throughout the code:
  `project-members.service.ts` `add()` rejects the owner with
  `BadRequestException`; on ownership transfer `project.service.ts`
  re-adds the old owner as member and removes the new owner from members.
  Never "fix" owner attribution by inserting a member row (would regress
  #2644). The owner is already in the project top group
  (`ensureProjectGroupMembers` computes
  `desiredUserIds = Set([ownerId, ...members])`) — the only correct shape
  is adding it to the `/{slug}/console/admin` role group via
  `ensureRoleGroupMembers`, not a member-row insert.
- SonarQube `ensureUser`/`findUser` (and GitLab's robot equivalents)
  manage the **robot** account (`login = project.slug`, `local: 'true'`,
  random password) for CI tokens — never reuse them to grant the owner. A
  locally-created local account won't map to the owner's SSO identity
  (Keycloak provisions that user at first sign-in) and recreates the
  #2510 email collision. If owner access is ever needed per-service, look
  the owner up **by email** and grant the **found SSO login** (the #2510
  fix rewrites robot emails to a per-project fake on every reconcile, so
  email is the unique deterministic key).
- Chart fixes go to helm-charts: no push right on
  cloud-pi-native/helm-charts → fork `yorha-operator/helm-charts`; first
  fork-PR CI lands `action_required` until a maintainer approves workflow
  runs. Helm template edits: the `patch` tool refuses Helm template YAML
  (its linter cannot parse `{{ }}` blocks) — edit via python one-liners,
  then verify with `helm template` renders (default value, override,
  empty opt-out). `pnpm vitest` in a jj workspace needs `CI=true` (else
  it prompts to purge node_modules).

## Registry (Harbor) reconciliation — idempotent create

- The registry plugin reconciles create races through a shared `ensure`
  util (`apps/backend/src/modules/integrations/registry/registry.utils.ts`):
  on a successful create OR a detected collision it calls `reload` to
  return the fresh object; a collision whose `reload` finds nothing
  rethrows; the 201 create body is empty so `reload` always supplies the
  real object.
- Harbor's "already exists" duplicate signal is NOT uniform per endpoint
  (verified on the live integration Harbor, 2026-09):

  | create target | duplicate signal |
  | --- | --- |
  | project (`POST /projects`) | real **HTTP 409** (bare) |
  | group member | **409**, body code `CONFLICT` |
  | robot | **400**, body code `CONFLICT` |
  | retention | **400**, body code **`BAD_REQUEST`**, message `"...already has retention policy N"` (identifiable ONLY by message text) |

  The shared gate `isRegistryConflict` accepts only a real 409 OR a 400
  with body code `CONFLICT`. A bare 409 IS a conflict — do not "fix" a
  reported `Harbor request failed (409)` by assuming a stale code path.
- Do NOT wrap every create path in `ensure` — it can only reconcile a
  collision its gate recognizes. Retention's signal (400 `BAD_REQUEST`,
  message-identifiable) is NOT one, so wrapping `ensureRetention` in
  `ensure` is dead weight. User-directed preference (PR #2647): write
  such endpoints as plain idempotent methods — read-then-create; on a
  create failure or a possible race, re-read the id to reconcile onto
  it, then write via PUT/update.
- Robots are **never rotated client-side** on a create conflict (the
  racing run owns the robot/secret — service-level `rotateRobot` is the
  explicit path).
- Absence sentinel across registry methods is `T | undefined`. Error
  bodies are parsed with zod; typed testing-utils makers
  (`makeOkResponse`, `makeConflictResponse`, `makeHttpConflictResponse`)
  replace `as` casts in specs.
- Validating registry changes against the live integration env needs a
  local integ Postgres in addition to Harbor+Vault. Provisioning, re-sync
  and delete must go through the event bus
  (`emitAsync('project.upsert'|'project.delete', project)`) to exercise
  the whole `handleUpsert`→`syncProject`→`ensureProject` flow, NOT by
  calling `ensureProject` directly (user-directed).

## GitLab `admin`/`auditor` instance flags

- Contract (user-directed, authoritative-mapping semantics — reverses
  the earlier promote-only ruling): `adminRoleFlag` maps only the
  project's `adminGroupPath`/`auditorGroupPath` roles. Empty mapping →
  `undefined` (no claim, no flag edit). A resolved mapping is
  AUTHORITATIVE: member → `true` (promote), non-member → `false`
  (demote); role removal therefore removes the GitLab instance flag. Do
  not reintroduce a false-strip in `upsertUser` — it would swallow
  legitimate demotions.
- `GitlabClientService.upsertUser` transmits `admin`/`auditor` verbatim
  into `Users.edit` for existing users (`undefined` keys are skipped by
  hasDiff). GitLab's edit API: `admin: true` sets the flag,
  `admin: false` demotes it; there is no neutral write.
- `upsertUser`'s hasDiff compares `editOptions.admin` against the raw
  GitLab row's `admin` key (gitbeaker 40.x: `is_admin` read / `admin`
  write) — the comparison never matches the flag, so the edit re-fires
  on every reconcile whenever any other field drifts. Known noise; the
  flags re-apply identically, so it is harmless post-reversal.
- `KeycloakJwtService.validatePayload` rewrites `User.adminRoleIds` from
  the JWT `groups` claim on EVERY authenticated request: a `managed`
  role whose `oidcGroup` is absent from the claim is dropped from the DB
  row. Under authoritative semantics token contents drive demotions — a
  flagholder whose token drops the mapped group is demoted on the next
  reconcile. Review any "admin flag lost" report against token contents
  first.

## Identity groups (Keycloak paths)

- **The platform admin group is `/admin`, NOT `console-admin`.**
  `adminGroupPath = '/admin'` (`packages/shared/src/utils/const.ts`);
  seeded AdminRole "Root Administrateur Plateforme" carries
  `oidcGroup: '/admin'`. It is the bootstrap admin group managed outside
  the Console (created manually or by script, never reconciled by
  `ensureRoleGroupMembers`) — docs that present `console-admin` as a
  Keycloak group are wrong; `console-admin` exists only as the Vault
  *identity-group name* (`CONSOLE_ADMIN_GROUP_NAME` in
  `vault.constants.ts`, aliased from the OIDC auditor path).
- Platform scopes: `/console/security` (audit), `/console/reader`
  (read). Auditor-path defaults differ per module — check the consuming
  module's constant before writing docs/specs for a path
  (`DEFAULT_AUDITOR_GROUP_PATH` in `vault.constants.ts` observed as
  `/console/readonly` on main, 2026-12).
- Project role groups are
  `/<slug>/console/{admin,devops,developer,security,readonly}`
  (`project.utils.ts generateProjectCreateInput`: 4 system roles at
  creation — admin, devops, developer, readonly; security exists only as
  plugin suffix). Role → group suffix renames happen gradually; grep the
  module constants, don't assume.

## Idempotent deletes (post-#2785 pattern)

A client-level `delete*` method absorbs "already absent" (404 /
module-local not-found predicate) as a warn-log no-op; the module util
owns the predicate, no shared wrapper (user rejected one — same ruling
as registry `ensure`). Census on main, 2026-11: sonarqube `deleteProject`
(404), keycloak `deleteGroup` (404 + 500-race re-fetch), vault
`deleteKvMetadata` client-level + mount/policy/approle/identity via
service `allSettled` + `isVaultNotFound` filter, nexus all four `delete*`
(`isNexusNotFound`), registry `deleteProject` (check-first + status-404
skip), observability (check-first no-op), gitlab `deleteInfraGroupRepo`
(`unlessNotFound`) — all conform. Remaining gaps: gitlab
`deleteProjectGroupRepo` routes the delete through
`ensureProjectGroupRepo` (CREATING lookup — resurrects an
already-deleted orphan if the subsequent remove fails) and its removes
carry no 404 tolerance; gitlab `deleteGroup`'s `Groups.remove` calls
(incl. `permanentlyRemove`) are unwrapped while the sibling infra path
wraps them in `unlessNotFound`.

## Review traps

- Detached HEAD can be the parent of the commit under audit: check
  `git merge-base --is-ancestor <fix> HEAD` before declaring a defect
  unfixed; review diffs against PR head, never session-start HEAD.
- Dead constants signal an unfinished permission tier: grep for usages
  before assuming a role mapping is honored (Harbor maintainer case).
- `jj git push` on a PR branch fetched from outside this clone errors
  `Non-tracking remote bookmark <name>@origin exists`: run
  `jj bookmark track <name>@origin` first, then
  `jj bookmark move <name> --to @` if the local bookmark predates
  tracking, then push. Verify with `git ls-remote` +
  `gh pr view --json headRefOid` (both must equal the local commit id).

## Project role management

Adding a system-managed role: the position ordering is explicit and the
seed lives in `project.utils.ts` (`generateProjectCreateInput`); every
existing project gains a role row (anti-join INSERT — see
`cpn-console-db-migrations`), and test fixtures plus e2e role lists are
part of the change.
