---
name: cpn-dev
description:
  "Use when contributing to this repo: issue-first lifecycle, workspace
  isolation, quality gates, PR workflow, or local Playwright E2E testing."
license: Apache-2.0
metadata:
  version: '1.3.0'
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
   creating. Complete opening via `cpn-issue` and `cpn-project`: reread Socle,
   `PI` and `Epic`.
2. **Triage before work**: set each empty, determinable field — labels
   from `gh label list`, never invented. Set and verify Assignee and Milestone
   at creation via `cpn-triage`.
3. **Branch from `origin/main`**, implement, commit.
4. **Draft PR** via `cpn-pr`: verify Socle, `PI`, `Epic`, draft state, exclusive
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
e2e server-nestjs ou une régression de contrat.

Before opening the PR:

```bash
pnpm format
pnpm lint
pnpm test # targeted specs at minimum
```

Run the full Playwright E2E suite when the change affects browser flows, API data, routing,
authentication, or E2E fixtures. The suite requires the CI stack and its seeded data; never run it
against `docker:dev`.

If a development stack is active, stop it with `pnpm docker:dev:clean` before starting CI because
both Compose configurations share container names and ports. If required `.env` files are missing,
run `bash ci/scripts/init-env.sh`; it copies templates without overwriting existing files.

Use the single E2E runner, then clean up even when the tests fail:

```bash
pnpm docker:e2e-ci
pnpm docker:e2e-ci:delete
```

## Pitfalls

- A responsive application stack is not proof that E2E fixtures are provisioned. `docker:dev` may start normally while E2E assumptions fail later; use `docker:e2e-ci` for the full suite.
