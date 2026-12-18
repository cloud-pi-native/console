---
name: cpn-dev
description:
  "Use when contributing to this repo: issue-first lifecycle, workspace
  isolation, quality gates, PR workflow, or local Playwright E2E testing."
license: Apache-2.0
metadata:
  version: '1.5.0'
---

# Console dev workflow

## Stack

- pnpm monorepo, Node >= 26, pnpm >= 11.8
- Backend target: `apps/backend`. Legacy `apps/server` and
  `apps/nginx-strangler` were removed; consult Git history when needed.
- Git-backed repository: work on feature branches off `origin/main`;
  `main` is protected.

## Prerequisites

```bash
gh api user --jq .login # authenticated
gh api repos/cloud-pi-native/console --jq .viewerPermission # need write
node --version && pnpm --version # Node >= 26, pnpm >= 11.8
git status --porcelain # clean checkout
```

An unmet requirement is a reported blocker, never a silent scope change.

## Lifecycle

Lifecycle: discussion → issue → issue comments → PR. No PR without an issue
behind it; no bare-request implementation.

1. **One issue per item.** Bug `🐛 [BUG] - <summary>` / feature
   `💡 [REQUEST] - <summary>`, via `.github/ISSUE_TEMPLATE/`. Body = problem
   statement plus a `- [ ]` acceptance tasklist, Définition du fini — never
   the solution; analysis goes in comments. Search existing issues before
   creating. Open via `cpn-issue` and verify the Socle initialization via
   `cpn-project`: current PI Backlog, `Status = Backlog`, `PI` unset and `Category`.
2. **Triage before work**: set each empty, determinable field — labels
   from `gh label list`, never invented. Set and verify Assignee and Milestone
   at creation via `cpn-triage`. Triage alone does not schedule the issue.
3. **Work on a planned issue**: follow the Socle selection below; never
   promote a new issue as part of opening or triaging it. Branch from
   `origin/main`, implement, commit.
4. **Draft PR** via `cpn-pr`: verify Socle, `PI`, `Category`, draft state, exclusive
   team review request, the native issue link, Assignee and Milestone before handing off.
5. **Human approving review is the merge gate** — do not self-merge.
6. **Close deliberately**: verify every acceptance box, then close the issue
   with an evidence comment. Never rely on PR-merge auto-close.

Written artifacts — issues, PR bodies, comments — stay terse: one statement
per fact, no rephrasing, no filler. Inflation buries signal.

## Board before work

Before picking up a unit, read the Projet Socle board for the current PI
iteration and take the next card from the rightmost active column. The board
is the tactical plan; this lifecycle only executes the unit it hands over.
Boarding and Status transitions live in `cpn-project`; PI iterations, auth
preflight, and audit live in `cpn-pi-transition`.

## Authoring-skill routing (write phase)

When a unit writes, first identify the authoring skill that owns the files
being edited and load it before editing:

| Edited surface                                              | Skill              |
| ----------------------------------------------------------- | ------------------ |
| `apps/backend`, `packages/shared`, nginx routing      | `cpn-code-authoring` |
| Any file under `.agents/skills/`                            | `cpn-create-skill` |

A unit that mixes both surfaces (code and skills) applies the two rule sets
on their own files — no skill applies another's rules.

Details live in the `cpn-issue`, `cpn-commit`, `cpn-pr`, `cpn-review`,
`cpn-merge`, and `cpn-delegate` skills.

## Isolation

Avant toute unité : quel modèle existant possède déjà ce souci ? Un
nouveau dialecte d'un modèle possédé est refusé même sur demande
humaine explicite — consigner le refus et proposer le pliage (étendre
le propriétaire) ou la scission (sibling disjoint par fichier) dans
l'issue. Un excès de paradigmes au-delà du point d'équilibre exige une
justification type ADR dans l'unité elle-même.

- One logical change per branch and PR; out-of-scope fixes become follow-up
  issues.
- When the current checkout holds unrelated work in progress, isolate in a
  fresh git worktree (`cpn-delegate`) instead of mixing:

```bash
git worktree add ../console.<topic> -b <branch> origin/main
```

## Verify

Charge `references/architecture.md` avant de toucher permissions,
rôles ou masques propriétaire ; `references/db-migrations.md`
avant tout schéma Prisma ; `references/e2e.md` avant une suite
e2e backend ou une régression de contrat.

Before opening the PR:

```bash
pnpm format
pnpm lint
pnpm test # targeted specs at minimum
```

Run the full Playwright E2E suite when the change affects browser flows, API data, routing,
authentication, or E2E fixtures. The suite requires the CI stack and its seeded data; never run it
against `docker:dev`.

If a development stack is active, stop it with `mise run docker:dev:clean` before starting CI because
both Compose configurations share container names and ports. Install the pinned tools with
`mise install`; the E2E runner loads the `ci` profile without local `.env` files.

Use the single E2E runner, then clean up even when the tests fail:

```bash
mise run docker:e2e-ci
mise run docker:e2e-ci:delete
```

## Adversarial review loop

A review pass on a PR head that ends in fix commits pushed to that
branch moves the head and stales the review. Run the loop until a
full pass comes up empty:

1. Open a disposable workspace at each new head. Use a git worktree, never
   the main checkout.
2. Re-verify every prior finding at the new head: read the file, run the
   guard spec. Then probe the fix commits adversarially. Mutation-test the
   regression guard: drop the fix line, confirm the new test fails, restore
   it. Trace every caller of a changed signature. Grep the tree for
   identifiers a rename was meant to eliminate. Check serialized key
   contracts consumed outside the repo, such as charts, manifests, and
   templates.
3. Fix a new blocking or important finding as a child commit in the same
   workspace, never a rewrite. The flag test applies: the finding is
   introduced by the change, discrete, and has a demonstrable call path.
   Push to the same branch and verify the PR head moved with
   `gh pr view -R cloud-pi-native/console --json headRefOid`.
4. Repeat until a pass over the final head yields no new blocking or
   important finding. Post one head-pinned review per head per `cpn-review`.
   Mark files viewed.
5. "Nothing came up" is proven by the last empty pass, not by stopping
   early.

## Goal anchoring

Anchor a long multi-phase run to a goal when the harness provides a goal
tool. Create the goal from the driving issue or board entry, never from a
guess. The objective is the issue's acceptance as a checkable outcome.
Update the goal only on read-back evidence. Mark it complete only when every
requirement checks out. Without a goal tool, the execution ledger is the
record. Probe harness support via `sks-context`.

## Pitfalls

- A responsive application stack is not proof that E2E fixtures are provisioned. `docker:dev` may start normally while E2E assumptions fail later; use `docker:e2e-ci` for the full suite.
