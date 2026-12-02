---
name: cpn-test
description: Use when running or interpreting the console test stack — unit, e2e, migration validation or the SonarQube gate — before pushing or on red CI.
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Routines de test console

Une routine par couche ; chaque routine pointe vers la référence qui
porte le détail. Ne re-dérive pas une commande : exécute celle qui
suit, puis lis le diagnostic dans la référence nommée.

## Ordre par défaut

1. Lint + type : `pnpm lint && pnpm -r typecheck` (racine du dépôt).
2. Unit : `pnpm test` (Vitest, via Husky `pre-push` aussi).
3. e2e : cf routine dédiée plus bas.
4. Migration : cf routine dédiée plus bas.
5. Quality Gate : SonarQube analyse (0 nouvelles issues) via
   `gh pr checks`.

## Routine e2e (server-nestjs)

Build des paquets internes avant tout
(`pnpm --filter @cpn-console/shared --filter @cpn-console/logger run
build`), sinon `tsc`/`nest build` ne résolvent pas `@cpn-console/*`.
Détail complet — specs HTTP-level, régressions de contrat des
services externes, pièges connus — : `cpn-dev/references/e2e.md`.

## Routine migration

Validation sur Postgres jetable avant toute ouverture de PR :
recette complète (conteneur, `prisma migrate dev`, seed de rôles,
suppression) : `cpn-dev/references/db-migrations.md`.

## Lecture des échecs

- Échec unit après merge de main : soupçonner un seed de rôle ou un
  masque de permission modifié — `cpn-dev/references/architecture.md`
  pour les masques, la table des seeds dans
  `cpn-dev/references/db-migrations.md`.
- Échec e2e de contrat : le service externe a changé de contrat, pas
  le test — vérifier le module `<outil>.constants.ts` avant de
  modifier la spec.
- CI rouge sur du non-testé : regarder `Check jobs status` d'abord,
  les étapes lint échouent avant les tests.
