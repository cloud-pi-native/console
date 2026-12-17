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

# Issues console

Norme issue-first du dépôt : pas de PR sans issue derrière (cycle de vie
dans le skill `cpn-dev`, liaison dans `cpn-pr`).

## Prérequis

- Les issues vivent sur `cloud-pi-native/console`.
- `gh` authentifié avec accès en écriture, vérifié :

```bash
gh api user --jq .login # authenticated
gh api repos/cloud-pi-native/console --jq .viewerPermission # write to triage
```

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Écrire pour toute personne intéressée par le projet

Appliquer ces règles à la rédaction ou la révision d'un **titre et d'une
description**, pas seulement à l'ouverture d'une issue. Une demande de
rédaction n'autorise pas la publication ni les changements de métadonnées.

- Rédiger en français pour toute personne connectée au projet ou intéressée
  par celui-ci, y compris les non-développeurs. Expliquer le besoin, qui est
  concerné, son impact et le résultat attendu. Prendre du recul par rapport aux
  notes d'implémentation ; ne pas se contenter de traduire leur jargon.
- **Avant de rédiger**, consulter systématiquement les pages pertinentes de
  https://cloud-pi-native.fr/ pour choisir les termes précis du projet.
  Utiliser les outils de navigation disponibles ou des extraits officiels
  identifiables fournis pour la tâche. Noter les pages consultées séparément du
  texte prêt à l'emploi ; n'ajouter une page à Références que si elle aide à
  comprendre le besoin, pas seulement pour prouver une recherche de vocabulaire.
- Préserver les termes documentés du projet et les libellés exacts
  d'interfaces. La documentation guide le vocabulaire, mais une ancienne
  description ne prouve pas le comportement actuel. Vérifier séparément les
  faits rapportés. Si un terme est absent des pages consultées, ambigu ou
  contredit par les preuves actuelles, indiquer l'écart et le périmètre de la
  consultation à part ; utiliser une description simple sans inventer de nom
  officiel. Si la documentation est inaccessible, le signaler et marquer la
  formulation comme provisoire plutôt que de prétendre qu'elle est vérifiée.
- Le titre nomme le problème ou le résultat attendu, pas un composant ou une
  implémentation proposée. Par exemple : « Préserver la configuration des
  déploiements lors du reprovisionnement », pas « Corriger le fallback du
  mapper ». N'appliquer que le préfixe exigé par le formulaire en vigueur ; ne
  pas recopier les marqueurs des issues historiques.
- Garder la description centrée sur le besoin et des critères d'acceptation
  observables. Laisser hypothèses, noms de composants et propositions
  d'implémentation dans les commentaires d'analyse ; les explications techniques
  détaillées vont avec le code et sa documentation colocalisée. Ne pas recopier
  un nom interne non défini dans le contexte rien que parce qu'il figurait
  dans les notes. Expliquer brièvement un terme technique indispensable, sans
  remplacer le vocabulaire précis du projet par des formulations vagues.
- Relire le titre et le corps ensemble : une personne étrangère au code
  peut-elle expliquer pourquoi ce travail compte et quel résultat est attendu ?
  Retirer les répétitions et les détails qui n'aident pas à répondre à cette
  question. Ne pas imposer de nombre de mots arbitraire ni combler les faits
  manquants par des détails inventés.

## Ouverture

1. Rechercher avant de créer — réutiliser une issue ouverte correspondante
   plutôt qu'un doublon : `gh issue list --repo cloud-pi-native/console
   --state open --search "<keywords>"`.
2. Résoudre et appliquer le formulaire en vigueur ci-dessus. Pour une issue
   parente, utiliser la convention Épic dédiée ci-dessous.
3. Rédiger le corps en **français**, avec les titres du formulaire. Décrire
   le besoin, le périmètre et l'impact ; quand le formulaire comporte une
   **Définition du fini**, utiliser une tasklist d'acceptation observable
   `- [ ]`. Ne pas prescrire de solution ; constats et analyses vont dans
   les commentaires.
4. Règles du texte libre : concis — un énoncé par fait, sans reformulation
   (discipline complète dans `cpn-dev`) ; paragraphes naturels, sans retour
   à la ligne forcé, ne jamais lancer de formateur sur un corps ; un `@`
   littéral dans la prose déclenche une mention utilisateur/équipe —
   l'entourer d'un code span.

5. Avant `gh issue create`, exécuter le pré-vol de la nouvelle issue dans
   `cpn-project`. Ne pas ouvrir l'issue si le PI Backlog courant ne peut
   pas être résolu.

```bash
gh issue create --repo cloud-pi-native/console \
  --title "<title from the effective form>" --label <form-label> --body-file <file>
```

Après l'ouverture, terminer l'initialisation Socle dans `cpn-project` :
vérifier `PI-Backlog`, `Status = Backlog`, `PI` non renseigné et `Epic`.
Appliquer `cpn-triage` immédiatement pour poser et relire `Assignee` et
`Milestone` sans promouvoir ni planifier l'issue. Rapporter les valeurs
manquantes avec l'URL de l'issue.

## Épic / issue parente

Ouvrir une Épic seulement si plusieurs tickets livrables séparément
concourent à un résultat commun qui mérite son propre suivi. Un ticket
ordinaire suffit pour une seule unité. Ni le milestone de livraison ni le
champ `Epic` de Socle ne créent la relation parent–enfant.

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

Remplir chaque champ vide et déterminable, de façon additive (`--add-label`
/ `--add-assignee`, jamais `--label`) ; ne jamais inventer une valeur que le
dépôt n'a pas — filtrer les labels contre `gh label list` :

```bash
gh issue edit <N> --repo cloud-pi-native/console \
  --add-label <label> --add-assignee "$ASSIGNEE" \
  --milestone "<milestone>"
```

- **labels** — depuis `gh label list`, amorcés par le marqueur du titre.
- **assignee et milestone** — résoudre et vérifier via `cpn-triage`.
- **Métadonnées Socle** — déléguer la découverte et la vérification à
  `cpn-project`. Un triage complet n'autorise pas une affectation
  d'itération ni une promotion.

L'issue appartient clairement à un autre dépôt `cloud-pi-native/*` ?
La transférer au lieu de re-trier : `gh issue transfer <N> <OWNER/REPO>`
— ne pas éditer ni fermer la source d'abord.

Une issue déjà triée reprend le triage quand sa preuve a bougé : corps
édité après triage, commentaires énonçant des faits postérieurs aux
métadonnées, diff d'une PR liée sortant de ses labels. Re-dériver depuis la
preuve courante, ne changer que les champs dont la dérivation a changé.
Chaque champ changé publie un commentaire de piste sur l'issue — champ,
ancien → nouveau, la preuve qui l'a forcé. Une édition de métadonnées
silencieuse est le défaut que cette règle prévient.

## Milestones

- Ciblé par **titre**. `--milestone 12` échoue : le numéro n'est pas un
  identifiant.
- Fermer un milestone laisse ses items ouverts avec le milestone grisé —
  balayer les items restants avant de le fermer.
- En créer un exige `due_on` en horodatage ISO complet avec fuseau
  (`2030-01-01T00:00:00Z`) ; une date nue est rejetée. Une échéance vient
  du calendrier de release seulement — jamais en inventer une.

## Itérer et clore

- Le corps reste l'énoncé stable du problème ; les décisions vont dans le
  fil de commentaires via `gh issue comment <N> --body-file <file>`, une
  ligne par décision ; les références durables sont ajoutées à la section
  Références du corps.

- La clôture est délibérée : vérifier chaque case `- [ ]` contre la
  preuve, puis `gh issue close <N> --comment "<evidence>"`. Ne jamais
  compter sur l'auto-fermeture à la fusion de PR, jamais fermer en silence
  — énoncer pourquoi. Un doublon lie l'issue canonique et se ferme **comme
  duplicate**, jamais comme `not planned` — quel que soit l'état propre de
  la canonique : une canonique fermée reste la référence vers laquelle on
  renvoie les lecteurs, donc la raison reste `duplicate`, pas
  `completed`.

  **Vérifier la capacité d'abord** — le flag est récent : un `gh` plus
  ancien (jusqu'à 2.86.0 au moins) ne connaît ni `--duplicate-of` ni
  `--reason duplicate` et échoue sur une issue réelle :

  ```bash
  gh issue close --help | grep -q -- '--duplicate-of' && echo supported
  ```

  Si supporté :

  ```bash
  gh issue close <N> --repo cloud-pi-native/console \
    --reason duplicate --duplicate-of <M> --comment "<evidence>"
  ```

  Absent, la voie API vérifiée — même clôture, même lien vers l'issue
  canonique :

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

  Relire le lien **sur l'issue canonique**, jamais sur le doublon : sa
  timeline porte un `MarkedAsDuplicateEvent` ; la timeline du doublon
  n'affiche que le `ClosedEvent`. Le numéro de la canonique seul ne prouve
  rien : il est identique pour chaque doublon, donc un vieux lien pourrait
  cautionner une clôture qui n'a jamais eu lieu. Sélectionner aussi le
  doublon, filtrer sur le type d'événement, et paginer tant que
  `hasNextPage` est vrai :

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

  `<M>` est la canonique, `<N>` le doublon tout juste fermé. Le lien ne
  tient que si un événement porte `canonical.number == <M>` et
  `duplicate.number == <N>`, tous deux dans ce dépôt ; suivre `endCursor`
  tant que `hasNextPage` est vrai et lire chaque page. Un événement absent
  est une clôture en échec à rapporter, jamais un succès. La même requête
  avec `-F m=<N>` doit rendre `totalCount: 0` : la timeline du doublon ne
  porte que le `ClosedEvent`, donc le lien ne s'y lit jamais.

### Statuts d'issue

Chaque issue porte un statut de planification à côté de
`state`/`state_reason` : `Backlog`, `Todo`, `In progress`, `In review`
(ouvertes) et `Done`, `Not planned`, `Duplicate` (fermées). Un statut de
clôture pose état et raison ensemble ; `gh issue close` ne pose que la
raison — le statut lui-même se déplace via l'API, et ses ids sont
par-dépôt, jamais en coder un en dur :

```bash
# lister les ids de statut — par dépôt
gh api graphql -f query='{ repository(owner:"cloud-pi-native", name:"console")
  { planningStatuses(first:10) { nodes { id name category { key } } } } }'
# poser (un PATCH REST avec le nom du statut convient aussi)
gh api graphql -f query='mutation($i:ID!,$s:ID!){ setIssueStatus(input:
  {issueId:$i,statusId:$s}){ issue { number state stateReason
  status { name } } } }' -f i=<node-id> -f s=<status-id>
# relecture : le statut et la raison de clôture concordent
gh api repos/cloud-pi-native/console/issues/<N> --jq '{state, state_reason, status}'
```

## Pitfalls

- La prose française n'est pas forcément accessible : « spike », noms de
  composants internes ou acronymes inexpliqués peuvent encore obscurcir le
  besoin.
- Une issue bien structurée peut encore être un plan d'implémentation.
  Garder ses critères d'acceptation sur le résultat attendu, pas sur les
  changements de code proposés.
- Un lien de documentation n'est pas la preuve que ses termes ont été lus ;
  lire le contenu pertinent et rapporter honnêtement les définitions
  indisponibles ou manquantes.

## Vérification

Pour une nouvelle issue, vérifier l'initialisation Socle via `cpn-project`, en plus de :

```bash
gh issue view <N> --repo cloud-pi-native/console \
  --json number,title,labels,state
```
