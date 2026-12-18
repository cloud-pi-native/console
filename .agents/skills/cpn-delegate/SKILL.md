---
name: cpn-delegate
description:
  "Use when isolating one unit of work in a fresh git worktree — the default
  working surface for every implementation unit."
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Isolation de travail console

Une unité de travail = un worktree à partir d'`origin/main`. Un checkout
contenant un travail en cours non lié n'est jamais la surface d'édition.

## Procédure

1. Ouvrir le worktree depuis la pointe du remote — un frère de la racine
   du dépôt, jamais à l'intérieur :

```bash
git worktree add ../console.<topic> -b <branch> origin/main
cd ../console.<topic>
```

- `<branch>` = `<type>/<slug>`, préfixe correspondant au type de commit
  (`feat/vault-rotation`, `docs/repo-skills`).
- Épingler `origin/main`, jamais le `main` local (périmé).
- `pnpm install` dans le worktree : les hooks Husky et les dépendances sont
  par worktree.

2. Implémenter, commiter selon `cpn-commit` — un changement logique.

3. Passer la porte d'isolation avant tout push : `git status --porcelain
   --untracked-files=all` est vide et `git diff --stat origin/main...HEAD`
   ne nomme que les fichiers de cette unité. Un fichier parasite bloque le
   push. Puis pousser et passer à `cpn-pr` (brouillon, corps en français,
   issue liée) :

```bash
git push -u origin <branch>
```

## Après l'atterrissage

Depuis la racine du dépôt d'origine :

```bash
git worktree remove ../console.<topic>
git branch -d <branch>
git fetch --prune
```

## Pitfalls

- `rm -rf` sur un worktree contenant du travail non commité — perte de WIP ;
  `git worktree remove` refuse tant que le worktree n'est pas propre.
- Se baser sur le `main` local — rebaser sur `origin/main` avant de pousser
  (`cpn-pr`).
- Deux unités dans un seul worktree — les correctifs hors périmètre
  deviennent des issues de suivi (`cpn-dev`).

## Vérification

```bash
git worktree list
git status --porcelain # propre avant de changer d'unité
```

## Voir aussi

`cpn-dev` (cycle de vie, portes qualité) · `cpn-commit` · `cpn-pr` ·
`cpn-merge` (atterrissage, nettoyage).
