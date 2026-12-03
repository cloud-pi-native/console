---
name: cpn-delegate
description:
  "Use when isolating one unit of work in a fresh git worktree — the default
  working surface for every implementation unit."
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Isolation du travail console

Une unité de travail = une worktree issue de `origin/main`. Un checkout
portant du travail sans rapport en cours n'est jamais la surface d'édition.

## Procédure

1. Ouvrir la worktree depuis la pointe du dépôt distant — une sœur de la
   racine du dépôt, jamais à l'intérieur :

```bash
cd ~/Source/Repos/github.com/cloud-pi-native/console
git worktree add ../console.<topic> -b <branch> origin/main
cd ../console.<topic>
```

- `<branch>` = `<type>/<slug>`, préfixe accordé au type de commit
  (`feat/vault-rotation`, `docs/repo-skills`).
- Épingler `origin/main`, jamais le `main` local (périmé).
- `pnpm install` dans la worktree : hooks Husky et dépendances sont
  par-worktree.

2. Implémenter, committer selon `cpn-commit` — un changement logique.

3. Pousser, puis remettre à `cpn-pr` (brouillon, corps en français, issue
   liée) :

```bash
git push -u origin <branch>
```

## Après l'atterrissage

```bash
cd ~/Source/Repos/github.com/cloud-pi-native/console
git worktree remove ../console.<topic>
git branch -d <branch>
git fetch --prune
```

## Pitfalls

- `rm -rf` sur une worktree portant du travail non commité — perte de WIP ;
  `git worktree remove` refuse sauf état propre.
- Base sur le `main` local — rebaser sur `origin/main` avant de pousser
  (`cpn-pr`).
- Deux unités dans une même worktree — les correctifs hors périmètre
  deviennent des issues de suivi (`cpn-dev`).

## Vérification

```bash
git worktree list
git status --porcelain # propre avant de changer d'unité
```

## Voir aussi

`cpn-dev` (cycle de vie, garde-fous qualité) · `cpn-commit` · `cpn-pr` ·
`cpn-merge` (atterrissage, nettoyage).
