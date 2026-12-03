---
name: cpn-discussion
description:
  "Use when opening, answering, converting, or closing a GitHub discussion in
  this repo: RFC framing, French prose, category by purpose, conversion to
  issue when converged."
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Discussions console

Les discussions sont la phase de convergence avant qu'une issue n'existe.
Une RFC atterrit ici, pas dans une issue. Une fois la convergence obtenue,
le résultat est une issue — une discussion ne porte jamais de travail
d'implémentation.

## Prérequis

- Discussions activées sur `cloud-pi-native/console`.
- `gh` authentifié ; les écritures de discussion exigent GraphQL, pas REST.

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Procédure

### 1. Ouvrir

1. Chercher d'abord parmi les discussions ouvertes — réutiliser un fil
   correspondant au lieu de le dupliquer.
2. Découvrir les catégories réelles à l'exécution, jamais de mémoire :

```bash
gh api graphql -f query='{ repository(owner:"cloud-pi-native",name:"console"){
  discussionCategories(first:20){ nodes{ id name } } } }'
```

3. Catégorie selon le propos : question → Q&A, proposition → Ideas, débat
   de convention ou d'architecture → la catégorie general/RFU du dépôt
   découverte à l'exécution.
4. Corps en français : contexte, question ouverte, options envisagées. Pas
   de tasklist d'acceptation — une discussion n'est pas une issue. Aucune
   solution embarquée ; c'est le fil qui la produit.

### 2. Répondre et modérer

- Répondre en français, constats appuyés par des preuves, un énoncé par
  fait.
- Marquer une réponse comme résolue seulement quand elle énonce un fait
  vérifié ou une décision ; un commentaire utile n'est pas une résolution.
- Un fil qui dérive vers l'implémentation s'arrête : énoncer que le résultat
  convergé migre vers une issue, puis convertir.

### 3. Convertir en issue

Quand une proposition converge :

1. Vérifier la convergence : une décision énoncée ou un fait vérifié, jamais
   une impression — un fil qui « semble » convergé continue d'être modéré
   jusqu'à l'émergence d'une décision.
2. Créer l'issue selon `cpn-issue`, avec l'URL de la discussion dans sa
   section Références.
3. Publier le commentaire de conversion sur la discussion — résumé de la
   décision, options écartées, lien vers l'issue — puis la fermer. L'issue
   porte le travail à partir de là.

### 4. Fermer

Fermer une fois la réponse donnée, la conversion faite, ou l'abandon énoncé
avec sa raison. Ne jamais supprimer une discussion — c'est la trace de la
décision.

## Vérification

Relecture `gh api graphql` de l'état de la discussion et, après conversion,
du numéro de l'issue liée dans le commentaire de clôture.

## Voir aussi

`cpn-issue` (le résultat convergé) · `cpn-dev` (cycle de vie).
