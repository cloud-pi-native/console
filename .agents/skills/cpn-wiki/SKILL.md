---
name: cpn-wiki
description:
  "Use when editing the repository wiki: Home stays the index, one owner per
  page, direct push without PR, clone the .wiki.git remote first."
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Wiki console

Le wiki est la base de connaissances du dépôt. Il vit dans son propre
remote git — `git@github.com:cloud-pi-native/console.wiki.git` — hors du
checkout principal, sans protection de branche ni revue de PR.

## Prérequis

```bash
git clone git@github.com:cloud-pi-native/console.wiki.git ~/Source/Repos/github.com/cloud-pi-native/console.wiki
```

Wiki activé sur le dépôt et clone inscriptible. Un prérequis manquant est
un blocage signalé, jamais un contournement silencieux.

## Règles

- **`Home.md` est l'index.** Chaque ajout, déplacement, renommage ou
  suppression de page met à jour `Home.md` dans le même commit.
- **Une page, un propriétaire.** Chaque page s'ouvre sur un commentaire HTML
  nommant le propriétaire et le propos :
  `<!-- owner: <team|login> | purpose: ... -->`.
- **Push direct, pas de PR.** Les push wiki contournent la protection du
  dépôt principal ; le contenu sensible pour l'org ou adjacent à des secrets
  ne va jamais sur le wiki — il reste dans le dépôt sous revue.
- **Liens relatifs uniquement** entre pages du wiki.
- Français pour la prose, anglais pour les identifiants et commandes,
  conforme au dépôt.

## Procédure

1. Cloner ou tirer le remote wiki — ne jamais supposer la copie locale à
   jour.
2. Éditer ou ajouter la page ; mettre à jour `Home.md` dans le même
   changement.
3. Committer avec la même forme conventionnelle que le dépôt principal,
   `docs: ...`.
4. Pousser sur `master` directement.
5. Relire : la tête `git ls-remote` a bougé, la page se rend dans la vue
   web.

## Pitfalls

- Éditer dans l'UI web puis pousser un clone local périmé — tirer avant
  chaque cycle d'édition ; l'UI et git partagent le même historique.
- Une page orpheline absente de `Home.md` est invisible pour les lecteurs —
  la mise à jour de l'index n'est pas optionnelle.
- Le remote wiki est `master`, pas `main`.

## Vérification

La tête `git ls-remote` égale le HEAD local après push ; `Home.md` liste la
page.

## Voir aussi

`cpn-commit` (forme du message) · `cpn-dev` (cycle de vie).
