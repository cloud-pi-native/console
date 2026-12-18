# Clustering des issues (rattachement aux épics)

Comment inventorier les épics, rattacher des issues, et juger « livré » d'après
les PR liées. Vérifié en production sur `cloud-pi-native` le 2026-12-17
(balayage org : 384 issues ouvertes, 22 épics, 135 liens de sous-issues).
Miroir adapté de `sks-triage/references/issue-clustering.md` (catalogue
shikanime-labs/skills) ; artefacts en français, spécificités cloud-pi-native.

## 1. Inventaire des épics

Un épic est une issue ouverte portant le label `epic` ou ayant
`subIssues.totalCount > 0` (pseudo-épic parent sans label). Énumérer par dépôt
en GraphQL paginé (`issues(first:100, after:$cursor)` avec `number title
labels subIssues(first:1){totalCount} parent{number}`) ; le REST masque
`parent`, GraphQL est la seule lecture fiable.

## 2. Rattacher un enfant à un épic

GraphQL uniquement ; le REST `POST .../parent` 404.

```bash
P=$(gh api repos/<R>/issues/<epic> --jq .node_id)
C=$(gh api repos/<R>/issues/<enfant> --jq .node_id)
gh api graphql -f query='mutation($p:ID!,$c:ID!){ addSubIssue(input:{issueId:$p, subIssueId:$c}){ issue{ number } } }' -F p="$P" -F c="$C"
```

Règles :

- Direction parent → enfant : `issueId` = épic, `subIssueId` = enfant. Inversé,
  l'erreur « circular dependency » est trompeuse.
- **Commentaire de trace sur l'enfant avant la mutation** (champ, ancien →
  nouveau, preuve). Un écrit de relation sans commentaire est une édition
  silencieuse.
- **Relecture faisant autorité** : REST `GET repos/<R>/issues/<parent>/sub_issues`
  — le `parent` de l'enfant et la connexion GraphQL `subIssues` peuvent être
  vides alors que le lien est vivant.
- « Sub issue may only have one parent » / « duplicate » est ambigu : le lien
  existait déjà ou a atterri malgré l'erreur. Relire en REST avant de conclure ;
  si l'enfant a déjà un parent, ne rien forcer — rapporter. Ne jamais retirer
  un rattachement posé par un acteur externe sans instruction.
- Respecter le filtre de contact de l'opérateur (ex. uniquement les issues
  assignées aux identités de l'opérateur) ; rapporter le reste sans toucher.

## 3. Niveaux de preuve « livré » (une mention ne suffit pas)

- **Livré** : une PR fusionnée dont le `closingIssuesReferences` côté PR inclut
  l'issue (GraphQL `pullRequest(number:){ merged closingIssuesReferences }`).
  Les événements timeline `cross-referenced`/`connected` sont des mentions,
  pas des close-links.
- **Mentionné seulement** : cross-référence timeline vers une PR fusionnée sans
  close-link — pas une preuve de livraison. Les commentaires de requalification
  antérieurs (« réouverture — critères non cochés ») priment sur toute mention.
- **Definition du fini** : une case `- [x]` exige une preuve vérifiée (diff/CI),
  pas un commentaire ni un label. Des critères non cochés = non livré, même
  avec une PR fusionnée rattachée.
- Conséquence : une issue livrée dans un jalon futur rejoint le jalon
  courant (le jalon = ce qui shippe) ; clôture en `completed` uniquement avec
  commentaire de trace et preuve.

## 4. Regroupement thématique des issues sans parent

Score = chevauchement de tokens titre + labels vs épics du même dépôt, plus
mots-clés de thèmes transverses. Tiers :

- **fort** — score >= 2 ou même thème que l'époc : rattacher.
- **faible** — score 1 seul : jugement humain ; jamais de rattachement auto.
- **aucun** — pas d'épic dans le dépôt : créer un épic thématique seulement si
  un cluster repo+thème tient >= 3 candidats, en suivant le template
  `EPIC.yml` de l'organisation (préfixe de titre `🌈 [EPIC] - `, label `epic`,
  sections Contexte / Besoin et périmètre / Définition du fini / Références).

## 5. Résultat mesuré (balayage 2026-12-17)

Couverture épic org : de 34,1 % à 46,5 % attachées après un passage fort +
thématique (37 liens `addSubIssue` vérifiés, 3 nouveaux épics thématiques,
3 no-ops rapportés là où l'enfant avait déjà un parent).
