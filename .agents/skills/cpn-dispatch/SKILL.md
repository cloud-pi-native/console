---
name: cpn-dispatch
description: "Use when a cloud-pi-native request needs routing."
version: 0.1.0
author: Automata
license: Apache-2.0
metadata:
  hermes:
    tags:
      - cloud-pi-native
      - routing
      - decision-tree
    related_skills:
      - cpn-dev
      - cpn-code-authoring
      - cpn-triage
      - cpn-dev (references/architecture.md)
      - dso-console-probing
platforms:
  - linux
  - macos
  - windows
---

# Request Dispatch

Entry point for any cloud-pi-native request. Before any work beyond one
probe, emit a one-line verdict on four axes — scope `S`, priority `P`,
depth `T`, size `Z` — and the single owning skill. The tree routes;
repair knowledge stays in the owning skill. Depth is not one dial: the
pair (P, T) budgets time, Z budgets blast radius, and they are decided
separately.

The goal is decoherence control. A request served by two skills, or
repair knowledge copied into a second, accretes locally-valid but
mutually incompatible models until the cost of any change is dominated
by translating among the copies — the catalog decays exactly as any
patchwork does. One request, one verdict, one owning skill: gates are
loaded, never re-taught; when the evidence moves mid-unit the verdict
re-emits instead of accreting a patch.

## The platform the request lands on

Cloud Pi is the ministry's internal cloud; Cloud Pi Native is its
application doctrine, fixed by the CCT (Cadre de Cohérence Technique).
The socle installs the platform, the console manages it, service teams
consume it through golden paths, and work lands on formation, then HP,
then prod. The process records itself in its own artifacts: decisions
become ADRs (`documentation-interne-socle`, Nygard shape, French),
programs become `[EPIC]` parent issues on the console tracker, and a
PR is reviewed against its ticket, its epic and its downstream
documentation trace. Route a request into that vocabulary; never
translate it out.

## When to Use

- Any new request naming a cloud-pi-native repo, env, formation, or
  board item, with no skill already committed to it.
- A request ambiguous between "answer", "fix", and "sweep" — the axes
  force the choice.
- Not for: work already inside a running unit — the owning skill owns
  its stop conditions and re-scoping.

## Procedure

### 1. Probe the evidence surface

One call, before classification: where would proof live?

| Surface | Probe |
| --- | --- |
| Live integration or HP formation | `dso-console-probing` (logs, DB, Keycloak) |
| Repo code | checkout state, `main@origin` head |
| Metadata (issue, PR, board, discussion) | `gh api` read of the live item |
| Socle infra (realm, certs, secrets) | nishir context, read-only |

Done when the surface is named and probed. Evidence not reachable is
`BLOCKED: <req> — <evidence> — <recovery>` per `cpn-dev`, never a
dispatch on narrative.

### 2. Scope — S

Highest matching row wins when several apply.

| | Scope | Owning skill | Gate before any edit |
| --- | --- | --- | --- |
| S1 | permissions, roles, owner binding | `cpn-dev` + `references/architecture.md` | load it first; owner and member are mutually exclusive |
| S2 | console module or feature code | `cpn-code-authoring` + `server-nestjs-module-conventions` | `makeXxx` test-only factories |
| S3 | DB schema, Prisma migration | `cpn-dev` + `references/db-migrations.md` | reversible; never edit a shipped migration |
| S4 | run the test stack or read a red CI run | `cpn-test` | one routine per layer, wrapper points at the owner |
| S5 | socle: Keycloak, Authelia, sops | `keycloak-socle-ops`, `sops-*` | decrypt-edit rules, MAC integrity |
| S6 | helm-charts | fork PR to `yorha-operator/helm-charts` | CI stays `action_required` until maintainer approves |
| S7 | docs and ADRs | `cpn-docs` | French; ADR = Nygard shape |
| S8 | metadata, boards, notifications | `cpn-triage` family | additive-only writes |

### 3. Priority — P, and the time budget — T

P sets T; no lane buys more time than it lists.

| | Lane | T budget | Shape |
| --- | --- | --- | --- |
| P0 | HP or prod broken | T1, this session | minimal verified fix; polish parked as a debt issue; no refactor inside the fix |
| P1 | someone blocked: red CI, review waiting | T2, one focused pass | root cause, land the unblock, park the remainder |
| P2 | normal request | T3, full gates | e2e, review, ledger N-of-N |
| P3 | backfill, hygiene, curiosity | batched | joins a sweep, never interrupts a hotter lane |

### 4. Size — Z, and the coordination rung

| | Blast radius | Rung |
| --- | --- | --- |
| Z1 | one file or endpoint | single jj workspace, `surgical-patch` |
| Z2 | one module or feature | one unit with test and e2e gates |
| Z3 | same change across N modules: constants files, the seven external-service modules | `cpn-delegate` fan-out |
| Z4 | cross-repo: console + helm-charts + socle | sequence the slowest gate first — the chart fork PR — then the console PR citing it |

Z3 and Z4 are declared at dispatch, not discovered mid-unit: a sweep
found while editing one module re-runs this step and re-emits.

### 5. Emit the verdict

One line: `S1/P1/T2/Z1 -> cpn-dev + cpn-code-authoring`. Then
run the owning skill. Land gated increments while analysis is still
open: every gate passed becomes a landable commit, not a note.

## Pitfalls

- **Permission-adjacent edits without S1 loaded.** Harbor conflict
  signals differ per endpoint; dead constants hide unfinished role
  tiers. The architecture skill is the guard, not a suggestion.
- **P0 treated as P2.** Refactoring inside an incident fix inflates the
  blast radius; the debt issue is the parking lot.
- **Depth inversion.** Investigation spend flows by P, not by interest:
  a P3 question never outranks a P1 waiter.
- **helm-charts direct push.** No push right; the fork PR is the only
  lane, and its `action_required` CI is expected, not a failure to poll.
- **Wrong rung.** Z3 run serially by hand, or a swarm spawned for a Z1:
  the rung is the minimum that fits, one way or the other.
- **Scope escalation mid-unit** without re-emitting the verdict; a
  changed S or Z re-runs steps 2-4.

## Verification

- The verdict names all four axes and exactly one owning skill.
- The owning skill was loaded via `skill_view` before any write.
- Probe evidence is captured as command and output, not narrative.
- `gh api user --jq .login` and push-right probes still pass per
  `cpn-dev`.

## See also

- `cpn-dev` — the family map and doctrine this tree routes into.
- `cpn-triage` — when the verdict is diagnose, with no fix yet.
- `dso-console-probing` — the live-env probe step 1 leans on.
- `cpn-dev/references/architecture.md` — the durable facts every S1 dispatch loads.
- `cpn-test` — the test-stack wrapper; deep detail per layer in
  `cpn-dev/references/{e2e,db-migrations,architecture}.md`.

Charge `references/coherence.md` avant de refuser un module pour cause
de décohérence : la porte complète, la surface de traduction et la borne
du point sweet, avec les motifs.
