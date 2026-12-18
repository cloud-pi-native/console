---
name: cpn-issue
description:
  "Use when drafting or revising issue titles and descriptions, opening,
  triaging, or closing an issue in this repo, including epics and their
  GitHub sub-issues."
license: Apache-2.0
metadata:
  version: 1.6.0
---

# Console issues

Issue-first repo norm: no PR without an issue behind it (lifecycle in the
`cpn-dev` skill, link-up in `cpn-pr`).

## Prerequisites

- Issues live on `cloud-pi-native/console`.
- `gh` authenticated with write access, verified:

```bash
gh api user --jq .login # authenticated
gh api repos/cloud-pi-native/console --jq .viewerPermission # write to triage
```

An unmet requirement is a reported blocker, never a silent scope change.

## Write for everyone interested in the project

Apply these rules when drafting or revising a **title and description**, not only when opening an issue. A drafting request does not authorize publication or metadata changes.

- Write in French for anyone connected to or interested in the project, including non-developers. Explain the need, who is affected, its impact and the expected outcome. Take a step back from the implementation notes; do not merely translate their jargon.
- **Before writing, systematically consult the relevant pages of https://cloud-pi-native.fr/** to choose the project's precise terms. Use the available browsing tools or identifiable official excerpts supplied for the task. Record the pages consulted separately from the copy-ready text; add a page to Références only when it helps understand the need, not just to prove a vocabulary lookup.
- Preserve documented project terms and exact interface labels. Documentation guides vocabulary, but an old description does not prove current behavior. Check the reported facts separately. If a term is absent from the consulted pages, ambiguous or contradicted by current evidence, state the gap and scope of the lookup separately; use a plain description without inventing an official name. If the documentation cannot be reached, report it and mark the wording as provisional rather than claiming it is verified.
- Make the title name the problem or expected outcome, not a component or proposed implementation. For example: « Préserver la configuration des déploiements lors du reprovisionnement », not « Corriger le fallback du mapper ». Apply only the prefix required by the effective form; do not copy markers from historical issues.
- Keep the description focused on the need and observable acceptance criteria. Leave hypotheses, component names and implementation proposals in analysis comments; detailed technical explanations belong with the code and its documentation. Do not copy an undefined internal name into the context just because it appeared in the notes. Explain an indispensable technical term briefly, without replacing precise project vocabulary with vague wording.
- Reread the title and body together: can someone unfamiliar with the code explain why this work matters and what result is expected? Remove repetitions and details that do not help answer that question. Do not impose an arbitrary word count or fill missing facts with invented detail.

## Resolve the effective form

Before drafting or reformatting, check the repository’s current `.github/ISSUE_TEMPLATE/` on its default branch. If it has no local forms, check the organisation’s default community-health repository (`cloud-pi-native/.github`). Use the form matching the request’s origin and purpose. For an existing issue, check its form label and context; a supplementary triage label or historical title is not proof of the form. If the form cannot be verified or remains ambiguous, report the gap rather than assuming a format.

Use the selected YAML form’s labels, section headings and title prefix (if any). A maintenance-team request uses `INTERNAL-REQUEST.yml` when that form applies: `internal` and no external request prefix. Add any further classification labels through `cpn-triage`, not as substitutes for form labels.

## Open

1. Search before creating — reuse a matching open issue instead of a
   duplicate: `gh issue list --repo cloud-pi-native/console --state open
   --search "<keywords>"`.
2. Resolve and apply the effective form above. For a parent issue, use the
   dedicated Épic convention below.
3. Write the body in **French**, using the form’s headings. Describe the need,
   scope and impact; where the form has a **Définition du fini**, use an
   observable `- [ ]` acceptance tasklist. Do not prescribe a solution;
   findings and analysis go in comments.
4. Free-text rules: terse — one statement per fact, no rephrasing (full
   discipline in `cpn-dev`); natural paragraphs, no hard wrapping,
   never run a formatter over a body; a literal `@` in prose triggers a
   user/team mention — wrap it in a code span.

5. Before `gh issue create`, run the new-issue preflight in
   `cpn-project`. Do not open the issue if the current PI Backlog cannot
   be resolved.

```bash
gh issue create --repo cloud-pi-native/console \
  --title "<title from the effective form>" --label <form-label> --body-file <file>
```

After opening, finish the Socle initialization in `cpn-project`: verify
`PI-Backlog`, `Status = Backlog`, `PI` unset and `Category`. Apply `cpn-triage`
immediately to set and reread `Assignee` and `Milestone` without promoting
or scheduling the issue. Report missing values with the issue URL.

## Épic / issue parente

Ouvrir une Épic seulement si plusieurs tickets livrables séparément
concourent à un résultat commun qui mérite son propre suivi. Un ticket
ordinaire suffit pour une seule unité. Ni le milestone de livraison ni le
champ `Category` de Socle (la swimlane du Kanban) ne créent la relation
parent–enfant.

1. **Épic.** Appliquer le parcours d’ouverture standard (dont Socle et
   triage). Indiquer le formulaire dédié `EPIC.yml` résolu ci-dessus dans
   toute proposition de création d’Épic, avec le titre
   `🌈 [EPIC] - <résultat>` et le label `epic` (le passer
   explicitement à `gh issue create --label epic` si le corps est fourni
   avec `--body-file`). Décrire le contexte, le besoin, le périmètre et la
   **Définition du fini** du résultat global. Garder les références utiles
   sans recopier les sous-issues en checklist. L’Épic n’est pas une unité
   exécutable à placer en `Ready` pour `cpn-iterate`. Le milestone d’un
   enfant n’est pas repris automatiquement sur l’Épic.
2. **Cadrage.** Selon le besoin, lier une décision d’architecture (ADR),
   des exigences produit (PRD) ou une réflexion de fond. Si ce cadrage
   demande du travail, le suivre dans un ticket enfant et y lier le
   livrable ; si le livrable existe déjà, le référencer dans l’Épic. Ne
   pas imposer les trois ni ouvrir le lot d’implémentation avant la
   décision sur la direction à suivre.
3. **Tickets de travail.** Ouvrir ou réutiliser les tickets nécessaires
   d’implémentation, de documentation et de campagne de recette (nouveauté
   ou non-régression). Les rattacher comme sous-issues natives GitHub ;
   poser séparément les dépendances (bloqueurs). Vérifier le parent de
   chaque ticket avant écriture : ne rien changer s’il est déjà rattaché
   à l’Épic, demander confirmation s’il a un autre parent, signaler un
   accès ou un état non vérifiable au lieu de forcer le rattachement.
4. **MR.** Rattacher la MR au ticket qu’elle réalise via `cpn-pr`, pas
   seulement à l’Épic. Si une campagne de recette ne change aucun fichier
   du dépôt, consigner sa preuve dans le ticket ou un compte rendu lié,
   sans créer de MR pour la forme.
5. **Clôture.** Appliquer la clôture délibérée ci-dessous à la définition
   du fini globale et citer les preuves. La fermeture de la dernière
   sous-issue ne suffit pas. Prendre [#3103 comme modèle](https://github.com/cloud-pi-native/console/issues/3103) :
   l’étude et la décision y sont le résultat attendu, pas la migration.

### Vérifier les rattachements GitHub

Relire le parent de l’enfant et la liste paginée de l’Épic. Utiliser
l’ID numérique de l’issue enfant, pas son numéro affiché ni son ID GraphQL.
Vérifier d’abord que l’enfant existe et est accessible : une erreur de
lecture ne prouve pas l’absence de parent. N’interpréter comme absence
que le `404` « No parent issue found » de l’endpoint `parent` pour un
enfant dont la lecture a réussi.

```bash
repo=cloud-pi-native/console
child_id=$(gh api "repos/$repo/issues/$child" --jq .id) # arrêter si échec
gh api "repos/$repo/issues/$child/parent" --jq .html_url
# Arrêter si la lecture est ambiguë ou si le parent diffère de l’Épic.
# Si le rattachement est autorisé et l’enfant n’a pas déjà un parent :
gh api --method POST "repos/$repo/issues/$epic/sub_issues" -F sub_issue_id="$child_id"
gh api "repos/$repo/issues/$epic/sub_issues" --paginate --jq '.[].html_url'
gh api "repos/$repo/issues/$child/parent" --jq .html_url
```

Comparer les URL complètes attendues à la relecture. Si l’enfant vit
ailleurs, utiliser son dépôt pour les lectures de l’enfant et de son
parent ; l’écriture reste sur le dépôt de l’Épic.

### Aligner des Épics existantes

Pour une passe de reprise, recenser les issues ouvertes et fermées dont
le titre contient `Epic` ou `Épic` sans distinction de casse. Ne pas
déduire le statut d’Épic du titre seul : lire le périmètre, les labels et
les relations natives. Soumettre le lot motivé (titre, label, corps,
relations ; cas inchangés ou ambigus) avant toute écriture. Préserver
l’état et les décisions historiques, puis relire chaque changement.

## Triage

Fill each empty, determinable field, additively (`--add-label` /
`--add-assignee`, never `--label`); never invent a value the repo doesn't
have — filter labels against `gh label list`:

```bash
gh issue edit <N> --repo cloud-pi-native/console \
  --add-label <label> --add-assignee "$ASSIGNEE" \
  --milestone "<milestone>"
```

- **labels** — from `gh label list`, seeded by the title marker.
- **assignee and milestone** — resolve and verify via `cpn-triage`.
- **Socle metadata** — delegate discovery and verification to `cpn-project`.
  Triage does not authorize an iteration assignment or promotion.

The issue clearly belongs to another `cloud-pi-native/*` repo? Transfer
instead of re-triaging: `gh issue transfer <N> <OWNER/REPO>` — do not edit or
close the source first.

An already-triaged issue re-enters triage when its evidence moved: body
edited after triage, comments stating facts the metadata predates, a linked
PR's diff outgrowing its labels. Re-derive from current evidence, change
only the fields whose derivation changed. Every changed field posts a trail
comment on the issue — field, old → new, the evidence that forced it. A
silent metadata edit is the defect this rule prevents.

## Milestones

- Addressed by **title**. `--milestone 12` fails: the number is not an
  identifier.
- Closing a milestone leaves its items open with the milestone greyed —
  sweep the remaining items before closing it.
- Creating one needs `due_on` as a full ISO timestamp with timezone
  (`2030-01-01T00:00:00Z`); a bare date is rejected. A due date comes from
  the release calendar only — never invent one.

## Iterate & close

- The body stays the stable problem statement; decisions go to the comment
  thread via `gh issue comment <N> --body-file <file>`, one line per decision;
  lasting references are appended to the body's Références section.

- Closure is deliberate: verify every `- [ ]` box against evidence, then
  `gh issue close <N> --comment "<evidence>"`. Never rely on PR-merge
  auto-close, never close silently — state why. A duplicate links the
  canonical issue and closes **as duplicate**, never as `not planned` —
  whatever the canonical's own state: a closed canonical stays the reference
  readers are sent to, so the reason is still `duplicate`, not `completed`.

  **Check the capability first** — the flag is recent: an older `gh` (at
  least up to 2.86.0) neither knows `--duplicate-of` nor accepts
  `--reason duplicate` and fails on a live issue:

  ```bash
  gh issue close --help | grep -q -- '--duplicate-of' && echo supported
  ```

  Supported:

  ```bash
  gh issue close <N> --repo cloud-pi-native/console \
    --reason duplicate --duplicate-of <M> --comment "<evidence>"
  ```

  Absent, the verified API path — same closure, same link to the canonical
  issue:

  ```bash
  gh api graphql -f query='
    query { repository(owner:"cloud-pi-native", name:"console") {
      issue(number:<N>) { id } } }' --jq .data.repository.issue.id   # <NODE-ID>
  gh api graphql -f query='
    mutation($i:ID!,$d:ID!) { closeIssue(input:{issueId:$i,
      stateReason:DUPLICATE, duplicateIssueId:$d}) { issue { number state
      stateReason } } }' -f i=<NODE-ID> -f d=<CANONICAL-NODE-ID>
  gh issue comment <N> --repo cloud-pi-native/console --body "<evidence>"
  ```

  Read the link back **on the canonical issue**, never on the duplicate:
  its timeline carries a `MarkedAsDuplicateEvent`; the duplicate's own
  timeline shows only the `ClosedEvent`. The canonical's number alone
  proves nothing: it is the same for every duplicate, so an old link
  would vouch for a closure that never happened. Select the duplicate
  too, filter on the event type, and page while `hasNextPage` is true:

  ```bash
  gh api graphql -f query='
    query($o:String!,$n:String!,$m:Int!,$a:String) {
    repository(owner:$o,name:$n) {
      issue(number:$m) { timelineItems(first:100,after:$a,
        itemTypes:[MARKED_AS_DUPLICATE_EVENT]) { totalCount
      pageInfo { hasNextPage endCursor }
      nodes { ... on MarkedAsDuplicateEvent { canonical { ... on Issue {
      number repository { name } } } duplicate { ... on Issue { number
      repository { name } } } } } } } } }' -f o=cloud-pi-native -f n=console \
      -F m=<M> -f a="" \
      --jq '.data.repository.issue.timelineItems'
  ```

  `<M>` is the canonical, `<N>` the duplicate just closed. The link holds
  only when one event has `canonical.number == <M>` and
  `duplicate.number == <N>`, both in this repository; follow `endCursor`
  while `hasNextPage` is true and read every page. A missing event is a
  failed closure to report, never a success. The same query with `-F m=<N>`
  must return `totalCount: 0`: the duplicate's timeline carries only the
  `ClosedEvent`, so the link is never read there.

### Issue statuses

Every issue carries a planning status beside `state`/`state_reason`:
`Backlog`, `Todo`, `In progress`, `In review` (open) and `Done`,
`Not planned`, `Duplicate` (closed). A closing status sets state and reason
together; `gh issue close` sets only the reason — the status itself moves
through the API, and its ids are per repository, so never hardcode one:

```bash
# list status ids — per repository
gh api graphql -f query='{ repository(owner:"cloud-pi-native", name:"console")
  { planningStatuses(first:10) { nodes { id name category { key } } } } }'
# set (a REST PATCH with the status name also works)
gh api graphql -f query='mutation($i:ID!,$s:ID!){ setIssueStatus(input:
  {issueId:$i,statusId:$s}){ issue { number state stateReason
  status { name } } } }' -f i=<node-id> -f s=<status-id>
# read-back: the status and the close reason agree
gh api repos/cloud-pi-native/console/issues/<N> --jq '{state, state_reason, status}'
```

Ce statut n'est pas facultatif : tout changement lié à l'issue le déplace —
`In progress` au début du travail, `In review` quand la PR passe ready,
`Done`/`Not planned`/`Duplicate` à la fermeture délibérée (règle complète
dans `cpn-dev`, Lifecycle). Un changement dont le statut de l'issue n'a pas
bougé est un changement incomplet.

## Pitfalls

- French prose is not necessarily accessible: « spike », internal component names or unexplained acronyms can still obscure the need.
- A well-structured issue can still be an implementation plan. Keep its acceptance criteria about the expected result, not the proposed code changes.
- A documentation link is not proof that its terms were checked; read the relevant content and report unavailable or missing definitions honestly.

## Verify

For a new issue, verify the Socle initialization via `cpn-project`, in addition to:

```bash
gh issue view <N> --repo cloud-pi-native/console \
  --json number,title,labels,state
```
