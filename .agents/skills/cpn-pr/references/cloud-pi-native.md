# Conventions PR cloud-pi-native

Charge au besoin : conventions qui débordent du corps du skill
(titres, ateliers de documentation, file d'attente de fusion).

- Titre **conventionnel** (`feat:`/`fix:`/`docs:`/`chore:`/`refactor:`/
  `revert:`/`build:`) ; Release Please dérive le bump de version du
  type là où il est configuré. Préfixe de branche aligné sur le type
  (`feat/`, `fix/`, `chore/`, `docs/`).

- Dépôts de documentation (`documentation`,
  `documentation-interne-socle`) : sujets de commit préfixés `doc:` ;
  elsewhere le titre de PR reste conventionnel.

- Corps : le `PULL_REQUEST_TEMPLATE.md` du dépôt fait foi (Pourquoi /
  Quoi / Vérification / Références). Le motif historique
  `Issues liées: #XXXX` suit (ne ferme pas) : vérifier que l'issue
  liée décrit réellement le changement, sinon le dire.

- Fusion console : la file d'attente du ruleset `main` est le seul
  chemin (`gh pr merge --auto --rebase` ; le squash est refusé).
  Repli quand `mergeStateStatus` = `BLOCKED` avec des checks verts :
  `gh workflow run 243523481 -f PR_NUMBER=<N>`.

- Jamais d'auto-fusion sur console : la review d'un autre collaborateur
  est requise.
