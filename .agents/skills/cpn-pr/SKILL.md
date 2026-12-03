---
name: cpn-pr
description:
  "Use when drafting or revising pull request titles and descriptions,
  opening, updating or triaging a PR, rebasing its branch, or resolving
  pull request conflicts in this repo."
license: Apache-2.0
metadata:
  version: 1.6.0
---

# Pull requests console

## Écrire pour toute personne intéressée par le projet

Appliquer ces règles à la rédaction ou la révision d'un **titre et d'une
description**, pas seulement à l'ouverture d'une PR. Une demande de
rédaction n'autorise pas la publication ni les changements de métadonnées.

- Écrire en français pour quiconque est connecté au projet ou s'y intéresse,
  y compris les non-développeurs. Expliquer pourquoi le changement compte,
  ce qu'il change concrètement et ses limites importantes. Une description
  de PR est un pas de recul sur le code, pas un rapport technique.
- **Avant d'écrire, consulter systématiquement les pages pertinentes de
  https://cloud-pi-native.fr/** pour choisir les termes précis du projet.
  Utiliser les outils de navigation disponibles ou des extraits officiels
  identifiables fournis pour la tâche. Consigner les pages consultées
  séparément du texte prêt à copier ; ne les inclure dans Références que
  si elles aident à comprendre le changement, pas seulement pour prouver
  une recherche de vocabulaire.
- Préserver les termes documentés du projet et les libellés exacts des
  interfaces. La documentation guide le vocabulaire, mais une ancienne
  description ne prouve pas ce que cette PR livre : vérifier le diff et les
  preuves de livraison séparément. Si un terme est absent des pages
  consultées, ambigu ou contredit par une preuve courante, énoncer l'écart
  et le périmètre de la recherche séparément ; utiliser une description
  simple sans inventer de nom officiel. Si la documentation est
  inaccessible, le signaler et marquer la formulation comme provisoire au
  lieu de la prétendre vérifiée.
- Faire du titre le nom du changement concret, pas de son mécanisme
  interne ; garder le préfixe conventional commit. Par exemple : « feat:
  préparer la gestion des fonctionnalités expérimentales dans la console »,
  pas « feat: amorcer le spike Experimental Features ».
- Sous Pourquoi et Quoi, ne garder que l'objectif, le périmètre utile et
  les limites qui affectent la compréhension. Laisser les inventaires de
  composants, les noms internes et les explications d'implémentation au
  code et à sa documentation colocalisée. Pour une intégration inachevée,
  décrire ce qui n'est pas encore possible au lieu de lister les outils
  restant à connecter : « les demandes ne sont pas encore appliquées aux
  services », pas « branchement flagd/OpenFeature à réaliser ». Expliquer
  brièvement un terme technique indispensable. Ne jamais simplifier au
  point de gommer une livraison partielle, une limite de sécurité, une
  validation manquante ou une action requise.
- Sous Vérification, résumer les contrôles et leurs résultats en langage
  ordinaire, en distinguant les résultats fournis des contrôles réellement
  exécutés. Énoncer les contrôles importants non exécutés. Ne pas inclure
  un log de commandes, des comptages de tests ni un inventaire de suites,
  et ne pas paraphraser chaque commande en une autre checklist technique.
  Préférer un résumé utile tel que « les tests automatisés et les contrôles
  du code ont réussi », quand la preuve le soutient. Préserver les preuves
  exactes utiles dans un **commentaire proposé séparé**, ou lier les
  preuves techniques existantes ; en révisant un corps existant, ne pas le
  jeter en silence ni publier un nouveau commentaire sans autorisation.
  Ne jamais inventer un contrôle réussi.
- Relire titre et corps ensemble : une personne non familière du code peut-
  elle expliquer pourquoi ce travail existe, ce qu'il change et ce qui
  reste non prouvé ? Retirer les répétitions et les détails qui n'aident
  pas à répondre à cette question, sans imposer un comptage de mots
  arbitraire.

## Prérequis

```bash
gh api user --jq .login # authentifié
gh api repos/cloud-pi-native/console --jq .viewerPermission # write, origin-only
git fetch origin && git rebase origin/main # à jour, sans conflit
```

- Une issue se tient derrière le changement — norme issue-first, pas de PR
  orpheline.
- Garde-fous qualité verts — voir le skill `cpn-dev` ; le hook Husky
  `pre-push` exécute déjà les tests unitaires.

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Avant l'ouverture

- Contrôle doublon/stack (OBLIGATOIRE) — lister les PR ouvertes ET
  récemment fermées (~30 j) ; si l'une livre déjà le changement (mêmes
  fichiers/intention), pousser dessus au lieu d'en ouvrir une seconde. Si
  le changement dépend d'une PR ouverte, baser la branche sur sa branche.

```bash
gh pr list --state open --json number,title,headRefName \
  --jq '.[] | "\(.number)\t\(.title)\t\(.headRefName)"'
```

- Rebaser sur `main` d'abord : `git fetch origin && git rebase origin/main`.
  Ne jamais pousser une branche en conflit.
- Garde-fou d'isolation (OBLIGATOIRE avant tout push) — la branche ne porte
  que les changements de l'unité : `git status --porcelain
  --untracked-files=all` est vide et `git diff --stat origin/main...HEAD`
  ne nomme que les fichiers de l'unité. Un artefact parasite ou le fichier
  d'une autre tâche arrête le push : le retirer, relire le diff, puis
  pousser.
- Le travail en doublon est écarté et la branche est sans conflit.

## Résoudre les conflits d'une PR existante

Suivre la [politique Git partagée](../../../docs/agents/git-and-release.md#resolving-pull-request-conflicts).
Garder cette opération séparée de l'atterrissage (`cpn-merge`).

1. Inspecter la cible de la PR, la tête distante, les relecteurs demandés et
   l'état de la worktree. Utiliser la worktree isolée existante quand elle
   est propre ; ne pas absorber du travail sans rapport. Récupérer la cible
   et la branche de PR, consigner leurs SHA et la tête locale précédente.
   Diagnostiquer les changements en conflit et obtenir l'approbation de
   réécriture et de push d'historique partagé avant de continuer. Ne pas
   rebase une PR sans conflit simplement parce qu'elle est derrière sa
   cible.
2. Exécuter `git rebase origin/<target>` (normalement `origin/main`). Pour
   chaque conflit, inspecter le commit rejoué et l'intention de la cible.
   Résoudre dans ce commit, stage les chemins explicites, puis
   `git rebase --continue`. S'arrêter sur l'ambiguïté ; ne pas choisir un
   côté à l'aveugle. Ne pas fusionner la cible ni créer un commit séparé de
   résolution de conflit. Préserver les commits logiques indépendants ; ne
   pas aplatir toute la PR par défaut.
3. Vérifier `git diff --check`, le diff final contre la cible et les
   différences depuis la tête précédente (changements de cible inclus).
   Exécuter les garde-fous qualité pour la surface changée. Confirmer que
   les commits voulus restent et qu'aucun commit de merge n'a été introduit.
4. Rapporter la branche, le remote, les commits réécrits et la validation.
   Avec approbation de publication, ne pousser que la ref de PR, en
   utilisant le SHA distant consigné avant réécriture :

   ```bash
   git push --force-with-lease=refs/heads/<branch>:<observed-remote-sha> origin HEAD:refs/heads/<branch>
   ```

   Jamais de force-push sur `main`, jamais de `--force` nu. Si le lease
   échoue, s'arrêter et inspecter les nouveaux commits distants ; ne pas
   rafraîchir le lease et retenter à l'aveugle.
5. Relire la tête de PR, l'état de conflit, la CI et `reviewRequests`. Ne
   demander que `cloud-pi-native/socle` et vérifier qu'il est l'unique
   relecteur demandé, sans utilisateurs individuels. Attendre l'approbation
   humaine renouvelée sur la tête réécrite avant d'atterrir ; ne pas
   fusionner dans le cadre de la résolution de conflit.

## Ouverture

- Les branches vivent sur le dépôt org lui-même ; origin-only, pas de fork.
  `main` est protégé ; seul `hotfix/*` peut contourner la règle de branche
  de feature, et le préfixe de branche accorde le type de commit : `feat/`,
  `fix/`, `docs/`, ...
- Ouvrir en **brouillon**, titre = sujet conventional commit, corps =
  `.github/PULL_REQUEST_TEMPLATE.md` en français, avec l'URL de l'issue
  sous `Références`. Résoudre l'issue exacte (dépôt et numéro) avant
  l'ouverture et vérifier qu'elle décrit ce changement ; sinon, la
  justification n'est pas consignée — le dire. La référence textuelle ne
  remplace pas le lien natif :

```bash
gh pr create --repo cloud-pi-native/console --draft --base main \
  --head <branch> \
  --title "<type>: <subject>" \
  --body-file <body> --reviewer cloud-pi-native/socle
```

Avant de rapporter la création comme complète :

1. Relire `body`, `isDraft`, `reviewRequests` et l'URL de PR avec
   `gh pr view`. Exiger la description attendue non vide ; utiliser un vrai
   fichier avec `--body-file`. Exiger `isDraft: true` et exactement une
   demande de revue : équipe `cloud-pi-native/socle`, aucun utilisateur.
   Avant de modifier une PR cloud-pi-native, inspecter ses demandes de
   revue ; après les avoir changées, vérifier le même ensemble. Si l'équipe
   ne peut être demandée, rapporter le blocage ; ne jamais substituer
   qui que ce soit.
2. Appliquer la procédure de création dans `cpn-project` et vérifier Socle,
   `PI` et `Epic`.
3. Lier l'issue par la relation native GitHub **Déploiement**. Vérifier
   d'abord `PullRequest.closingIssuesReferences` ; si l'issue exacte est
   absente, appeler GraphQL `addCloseIssueReferences` avec le node ID de
   l'issue (`issueId`) et le node ID de la PR (`pullRequestIds`), puis
   relire la relation et concorder dépôt et numéro. Garder le lien pour la
   traçabilité ; la fermeture automatique à la fusion est désactivée, et la
   clôture d'issue reste délibérée (`cpn-issue`).
4. Appliquer `cpn-triage` pour poser et relire `Assignee` et `Milestone`.
5. Sur tout échec, rapporter l'URL de PR existante, les valeurs vérifiées
   et l'action restante. Si la création a rendu une erreur, chercher une PR
   sur la tête exacte avant de retenter : la PR peut exister même si
   l'ajout de relecteur a échoué.

- Le corps est du texte libre : prose naturelle, pas de retour à la ligne
  dur, jamais passer un formateur sur un corps.
- Un `@` littéral dans la prose déclenche une mention utilisateur/équipe —
  l'envelopper dans un span de code.
- Référencer les issues comme `#N` quand la référence se tient seule — le
  rendu est un lien riche. Les références inter-dépôts portent
  `owner/repo#N` ou une URL complète.

## Triage après création

Poser chaque champ vide et déterminable, de façon additive (`--add-label` /
`--add-assignee`, jamais `--label`) :

- **labels** — depuis `gh label list`, jamais de mémoire. Le type
  conventional → label correspondant ; changements de doc → `docs` (le vrai
  label de ce dépôt ; `documentation` n'existe pas).
- **assignee et milestone** — résoudre et vérifier via `cpn-triage`.
- **reviewers** — suivre la règle de l'équipe exclusive et la relecture sous
  Ouverture ; une demande existante n'est pas une preuve de conformité.

## Après l'ouverture

- Garder le brouillon jusqu'au garde-fou ready ci-dessous. Une approbation
  humaine est requise pour l'atterrissage — jamais d'auto-fusion.
- Vérifier `mergeable=MERGEABLE` après soumission et après chaque révision
  avec `gh pr view <N> --json mergeable,mergeStateStatus`.
  `CONFLICTING` signifie que le rebase n'a pas pris ; `BEHIND` signifie que
  `main` a bougé — rebaser à nouveau. GitHub calcule `mergeable` en retard :
  un rebase + push frais force le recompute ; ne pas déclarer fini sur un
  état périmé.
- Sur révision (nouveaux commits poussés) : réconcilier les threads de
  revue avant de redemander la revue — traiter les remarques pertinentes
  dans le diff, résoudre les autres avec une justification d'une ligne,
  jamais en silence. Les nouveaux commits annulent la revue et la CI
  antérieures ; relancer le garde-fou ready sur la nouvelle tête.
- **Passer ready seulement au garde-fou :** CI verte sur la tête poussée,
  corps réconcilié avec le diff, puis
  `gh pr ready <N> --repo cloud-pi-native/console`.
  Vérifier avec `gh pr view <N> --json isDraft` → `false`.
- La CI inclut le SonarQube Quality Gate. Quand tous les checks sont verts
  mais `mergeStateStatus` est `BLOCKED`, enqueuer :

```bash
gh workflow run 243523481 --repo cloud-pi-native/console -f PR_NUMBER=<N>
```

L'atterrissage une fois les garde-fous franchis (ledger, threads, CI,
approbation humaine) : `cpn-merge`.

## Pitfalls

- Ajouter un commit de merge pour résoudre les conflits de PR — rebase et
  absorber la résolution dans les commits concernés à la place.
- Traiter tous les force-push comme interdits — `main` est interdit ; une
  réécriture autorisée de branche de PR utilise un `--force-with-lease`
  épinglé.
- Aplatir des commits indépendants juste parce que des conflits ont été
  résolus — préserver leurs frontières logiques.

Scénarios de résolution de conflit : [evals/evals.json](evals/evals.json).

- La prose française n'est pas forcément accessible : « spike » et
  « évaluateur intégré » cachent encore l'objectif à un lecteur non
  familier du code.
- Une liste de commandes de test réussies peut enterrer le changement
  lui-même. Garder leurs résultats exacts séparément et retenir les limites
  de validation significatives dans la description.
- Un lien de documentation n'est pas la preuve que ses termes ont été
  lus ; lire le contenu pertinent et rapporter honnêtement les définitions
  indisponibles ou manquantes.
