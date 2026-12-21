---
name: cpn-review
description:
  "Use when reviewing a PR or reconciling its review threads in this repo:
  ticket/Epic scope, documentation and downstream impact, French findings,
  DoD ledger, never merge."
license: Apache-2.0
metadata:
  version: 1.3.0
---

# Console PR review & reconciliation

Review = read + verdict. Reconciliation = threads + DoD ledger + CI report.
Neither merges — merge follows human approval; see `cpn-merge`.

## Prerequisites

```bash
gh api user --jq .login # authenticated
gh pr view <N> --repo cloud-pi-native/console # PR exists
```

- Review covers others' work — never review or approve your own PR.

An unmet requirement is a reported blocker, never a silent scope change.

## Review

1. **Context** — `gh pr view <N> --repo cloud-pi-native/console`: title, body,
   linked issue; review the current PR head and confirm the diff matches the
   stated scope: `gh pr diff <N> --name-only`. Never report, request or
   otherwise mention a rebase onto `main` or branch drift in the review
   verdict or comments, including to state that no action is needed. Never
   reformulate it as a negative instruction either. In response to a request
   about branch state, report only actual integration conflicts or behavior
   issues, CI and Merge Queue status on that point. Delivery pressure does
   not waive the context and impact checks below.
2. **Ticket, Epic and references** — resolve the actual linked issue using
   GitHub's native links and the PR references. Compare the PR's claims, diff
   and test evidence to the issue's acceptance criteria. Read its GitHub
   parent/Epic, its Socle `Category` when set, and relevant referenced issues or
   PRs, including in other repositories. If reporting the Kanban swimlane,
   use its exact field name (`Category`); do not infer a parent or delivery
   scope from it. Distinguish what must ship in
   this PR from work explicitly assigned to another ticket; cite those links.
   Ask for a narrower PR description if it implies delivery of deferred work.
   Report absent, ambiguous or inaccessible links; do not silently choose a
   scope or mark acceptance criteria met without evidence.
3. **Documentation and downstream impact** — trace changed behavior and
   contracts to their consumers: user/admin workflows, configuration,
   deployment, migrations, operations or images. Read the relevant public
   documentation, `documentation-interne-socle`, `socle`, `helm-charts`,
   Dockerfiles, image publication or pipeline definitions in the relevant
   `cloud-pi-native` repositories. Follow concrete links, paths, settings or
   consumers; do not audit unrelated repositories. Check that instructions
   still match the delivered behavior and that downstream consumers remain
   compatible, including any required ordering or companion change. Do not
   change another repository or create follow-up issues without authorization.
4. **High-level** — architecture fit: `apps/backend` is the only
   backend target; legacy `apps/server` is available only in Git history. API contracts in
   `packages/shared`; hook lifecycle `pre → main → post` with `revert` on
   failure; permission checks at the router via BigInt bitmasks. Cross-check
   the diff against related issues/PRs (changed paths, symbols, subject
   keyphrase) before the verdict: do not re-flag a tradeoff a closed issue
   already accepted; cite an open issue covering the same change.
5. **Line-by-line** — YAGNI first: anything deletable or replaceable by the
   stdlib is a finding. A deliberate corner-cut carries a `ponytail:` comment
   naming the ceiling and the upgrade path.
6. **Verdict** — findings in French, one comment per finding, inline when
   the diff has an anchor, otherwise in the review body. Prefix with severity:
   🔴 `blocking`, 🟠 `important`, 🟡 `nit`, ⚪ `suggestion`, ✨ `praise`.
   Give a 2–3 sentence verdict and a short context/impact record covering
   ticket/Epic, documentation and downstream surfaces. For each, report
   `vérifié` with evidence, `sans impact` with rationale, or `non vérifié`
   with the reason and what would resolve it. Cite inspected tickets, pages,
   paths or check output without exposing private content in a public review.
   A required check that cannot be completed means an incomplete review:
   comment and withhold approval; do not turn uncertainty into a finding.
   Green CI does not prove a contextual or downstream check succeeded.

```bash
gh pr review <N> --repo cloud-pi-native/console \
  --request-changes --body "…" # only on blocking/important findings
gh pr review <N> --repo cloud-pi-native/console \
  --approve --body "…" # checks complete and no blocking/important findings
gh pr review <N> --repo cloud-pi-native/console \
  --comment --body "…" # incomplete review without a confirmed blocker
```

A `blocking`/`important` finding qualifies only when it is discrete,
actionable, and demonstrates a delivery problem introduced by the change:
show the failing call path, the unmet requirement assigned to this PR, or
the affected documentation or downstream contract. A missing procedure
necessary for safe deployment or a proven incompatibility can qualify;
a pre-existing gap unrelated to this delivery, or an inaccessible source
alone, cannot. A deliberate behavior change is not a defect by itself.
Nothing qualifies and required checks are complete → state `No findings.`;
never invent one. Scan added lines for
hard-coded secrets, injection, `eval`/`exec`, unsafe deserialization, path
traversal, XSS — any match is `blocking` regardless of call path. Cite
evidence as the exact `- old` → `+ new` diff lines or command output in a
fenced block, never a prose summary of what the output "shows".

Commitlint violations → suggest the corrected conventional message; the
author amends.

## Reconcile

1. **Ledger DoD** — criteria = the linked issue's `- [ ]` tasklist; verify
   each against the diff, CI and contextual evidence from the review. Tick a
   box only with evidence posted first; report unmet criteria without ticking
   them. No linked issue → report `sans ledger` and request clarification if
   the missing link prevents a scope check.
2. **Threads** — an unresolved inline thread is an unfinished review:
   pertinent → address it or add it to the issue ledger; irrelevant → reject
   with a stated rationale, then resolve. Resolution is the GraphQL mutation —
   a reply alone does not close the thread:

   ```bash
   gh api graphql -f query='mutation($id: ID!) {
     resolveReviewThread(input: {threadId: $id}) { thread { isResolved } }
   }' -f id=<threadId>
   ```

   **Resolving threads does not clear `CHANGES_REQUESTED`** — that state
   comes from submitted reviews, not thread state. After resolving threads
   or pushing a fix, re-request the reviewer, then re-verify approval on
   the new head.

   Read `reviewRequests` **before** any mutation:

   ```bash
   gh pr view <N> --repo cloud-pi-native/console --json reviewRequests
   ```

   `--add-reviewer` re-requests the team **and keeps every request already
   present** — it sends the current reviewers plus the team, replacing the
   whole set. An individual reviewer requested before the call therefore
   stays requested after it: their `CHANGES_REQUESTED` is reconducted and
   can outlive the fix.

   - **No other reviewer is requested** — `reviewRequests` holds the team
     alone or is empty; both are the same case: nobody else's review would be
     reconducted. Run the call, then verify the set holds exactly the team at
     read-back:

     ```bash
     gh pr edit <N> --repo cloud-pi-native/console --add-reviewer cloud-pi-native/socle
     gh pr view <N> --repo cloud-pi-native/console --json reviewRequests,reviews
     ```

   - **Other reviewers are present** — never remove them nor re-add Socle
     through a call that would reconduct them: expose the case, stop and
     signal it. An individual request is withdrawn by the person who
     posted it, not by this procedure.
   - **The team cannot be requested** — the call fails or `reviewRequests`
     still lacks the team at read-back: signal the blockage, never
     substitute an individual reviewer.

   Never `--remove-reviewer` to re-request. `gh pr edit` sends one
   `requestReviewsByLogin(union: false)` whose reviewer set is
   `(add ∪ current) − remove`: two separate calls leave the PR with no
   reviewer between them, and `--remove-reviewer X --add-reviewer X` in one
   call yields the empty set — the PR silently loses its only reviewer.
   Pass the team fully qualified: `gh pr edit` sends a bare team name
   nowhere, returns success and replaces the set without it — an
   `org/team-slug` is the only form the mutation accepts.

3. **Approval + CI** — a human approving review from another collaborator on
   the current head, re-reviewed after new commits; `gh pr checks <N>`. The
   SonarQube Quality Gate requires 0 new issues; when every check is green
   but `mergeStateStatus` is `BLOCKED`, enqueue. Always pass `--ref` with
   the PR's head branch: without `--ref`, `workflow_dispatch` starts from
   the default branch and builds `main` under the PR's image label:

   ```bash
   pr_branch=$(gh pr view <N> --repo cloud-pi-native/console --json headRefName --jq .headRefName)
   gh workflow run 243523481 --repo cloud-pi-native/console --ref "$pr_branch" -f PR_NUMBER=<N>
   ```

4. **Report only** — verdict: ledger N/N · approval state ·
   threads resolved or pending with rationale · CI green/pending/failing ·
   ticket/Epic, documentation and downstream impact checks with evidence or
   reasons they remain unverified. Never merge from here.

Review scenarios: [evals/evals.json](evals/evals.json).
