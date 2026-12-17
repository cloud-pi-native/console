---
name: cpn-dev
description:
  "Use when contributing to this repo: issue-first lifecycle, workspace
  isolation, quality gates, PR workflow, or local Playwright E2E testing."
license: Apache-2.0
metadata:
  version: '1.4.0'
---

# Workflow de dev console

## Pile technique

- Monorepo pnpm, Node >= 26, pnpm >= 11.8
- Cible backend : `apps/backend`. Les legacy `apps/server` et
  `apps/nginx-strangler` ont été supprimés ; consulter l'historique Git au
  besoin.
- Dépôt Git : travailler sur des branches de feature issues de
  `origin/main` ; `main` est protégé.

## Prérequis

```bash
gh api user --jq .login # authentifié
gh api repos/cloud-pi-native/console --jq .viewerPermission # write requis
node --version && pnpm --version # Node >= 26, pnpm >= 11.8
git status --porcelain # checkout propre
```

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Cycle de vie

Cycle de vie : discussion → issue → commentaires d'issue → PR. Pas de PR
sans issue derrière ; pas d'implémentation sur simple demande.

1. **Une issue par item.** Bug `🐛 [BUG] - <résumé>` / feature
   `💡 [REQUEST] - <résumé>`, via `.github/ISSUE_TEMPLATE/`. Corps =
   énoncé du problème plus une tasklist d'acceptation `- [ ]`, Définition
   du fini — jamais la solution ; l'analyse va en commentaires. Chercher
   les issues existantes avant de créer. Ouvrir via `cpn-issue` et
   vérifier l'initialisation Socle via `cpn-project` : Backlog du PI
   courant, `Status = Backlog`, `PI` non renseigné et `Epic`.
2. **Triage avant travail** : poser chaque champ vide et déterminable —
   labels depuis `gh label list`, jamais inventés. Poser et relire
   Assignee et Milestone à la création via `cpn-triage`. Le triage seul
   ne planifie pas l'issue.
3. **Travailler une issue planifiée** : suivre la sélection Socle
   ci-dessous ; ne jamais promouvoir une nouvelle issue lors de son
   ouverture ou de son triage. Brancher depuis `origin/main`, implémenter,
   committer.
4. **PR en brouillon** via `cpn-pr` : vérifier Socle, `PI`, `Epic`, état
   brouillon, demande de revue d'équipe exclusive, lien d'issue natif,
   Assignee et Milestone avant remise.
5. **La revue approbatrice humaine est le garde-fou de fusion** — pas
   d'auto-fusion.
6. **Clôture délibérée** : vérifier chaque case d'acceptation, puis fermer
   l'issue avec un commentaire de preuve. Ne jamais compter sur
   l'auto-fermeture à la fusion de PR.

Les artefacts rédigés — issues, corps de PR, commentaires — restent
laconiques : un énoncé par fait, pas de reformulation, pas de remplissage.
L'inflation enterre le signal.

## Le board avant le travail

Avant de prendre une unité, lire le board du Projet Socle pour l'itération
PI courante et prendre la carte suivante dans la colonne active la plus à
droite. Le board est le plan tactique ; ce cycle de vie n'exécute que
l'unité qu'il remet. Boarding et transitions de Status vivent dans
`cpn-project` ; itérations PI, prévol d'auth et audit vivent dans
`cpn-pi-transition`.

## Routage des skills de rédaction (phase d'écriture)

Quand une unité écrit, identifier d'abord le skill de rédaction propriétaire
des fichiers édités et le charger avant d'éditer :

| Surface éditée | Skill                |
| -------------- | -------------------- |
| `apps/backend`, `packages/shared`, routing nginx | `cpn-code-authoring` |
| Tout fichier sous `.agents/skills/` | `cpn-create-skill` |

Une unité qui mélange les deux surfaces (code et skills) applique les deux
jeux de règles sur leurs propres fichiers — aucun skill n'applique les
règles d'un autre.

Le détail vit dans les skills `cpn-issue`, `cpn-commit`, `cpn-pr`,
`cpn-review`, `cpn-merge` et `cpn-delegate`.

## Isolation

Avant toute unité : quel modèle existant possède déjà ce souci ? Un
nouveau dialecte d'un modèle possédé est refusé même sur demande
humaine explicite — consigner le refus et proposer le pliage (étendre
le propriétaire) ou la scission (sibling disjoint par fichier) dans
l'issue. Un excès de paradigmes au-delà du point d'équilibre exige une
justification type ADR dans l'unité elle-même.

- Un changement logique par branche et par PR ; les correctifs hors
  périmètre deviennent des issues de suivi.
- Quand le checkout courant porte du travail sans rapport en cours,
  s'isoler dans une git worktree fraîche (`cpn-delegate`) au lieu de
  mélanger :

```bash
git worktree add ../console.<topic> -b <branch> origin/main
```

## Pitfalls

- Une stack applicative responsive n'est pas la preuve que les fixtures E2E
  sont provisionnées. `docker:dev` peut démarrer normalement tandis que les
  hypothèses E2E échouent plus tard ; utiliser `docker:e2e-ci` pour la
  suite complète.

## Vérification

Charger `references/architecture.md` avant de toucher permissions,
rôles ou masques propriétaire ; `references/db-migrations.md`
avant tout schéma Prisma ; `references/e2e.md` avant une suite
e2e server-nestjs ou une régression de contrat.

Avant d'ouvrir la PR :

```bash
pnpm format
pnpm lint
pnpm test # specs ciblées au minimum
```

Exécuter la suite Playwright E2E complète quand le changement touche des
flux navigateur, des données d'API, le routing, l'authentification ou les
fixtures E2E. La suite exige la stack CI et ses données seedées ; ne jamais
l'exécuter contre `docker:dev`.

Si une stack de développement est active, l'arrêter avec
`mise run docker:dev:clean` avant de lancer la CI, car les deux
configurations Compose partagent les mêmes noms de conteneurs et ports.
Installer les outils épinglés avec `mise install` ; le lanceur E2E charge le
profil `ci` sans fichiers `.env` locaux.

Utiliser le lanceur E2E unique, puis nettoyer même en cas d'échec :

```bash
mise run docker:e2e-ci
mise run docker:e2e-ci:delete
```
