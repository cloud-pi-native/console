---
name: cpn-dispatch
description: "Use when a cloud-pi-native request needs routing."
version: 0.1.0
author: Automata
license: Apache-2.0
metadata:
  hermes:
    tags:
      - cloud-pi-native
      - routing
      - decision-tree
    related_skills:
      - cpn-dev
      - cpn-code-authoring
      - cpn-triage
      - cpn-dev
      - dso-console-probing
platforms:
  - linux
  - macos
  - windows
---

# Aiguillage des requêtes

Point d'entrée de toute requête cloud-pi-native. Avant tout travail au-delà
d'une sonde, émettre un verdict d'une ligne sur quatre axes — périmètre `S`,
priorité `P`, profondeur `T`, taille `Z` — et le skill propriétaire unique.
L'arbre aiguille ; le savoir de réparation reste dans le skill propriétaire.
La profondeur n'est pas un seul cadran : la paire (P, T) budgete le temps,
Z budgete le rayon d'impact, et ils se décident séparément.

Le but est le contrôle de la décohérence. Une requête servie par deux
skills, ou un savoir de réparation copié dans un second, accumule des
modèles localement valides mais mutuellement incompatibles jusqu'à ce que
le coût de tout changement soit dominé par la traduction entre les copies —
le catalogue se dégrade exactement comme n'importe quel patchwork. Une
requête, un verdict, un skill propriétaire : les garde-fous se chargent,
ne se ré-enseignent jamais ; quand la preuve bouge en cours d'unité, le
verdict est réémis au lieu d'accumuler un rustine.

## La plateforme sur laquelle la requête atterrit

Cloud Pi est le cloud interne du ministère ; Cloud Pi Native est sa
doctrine d'application, fixée par le CCT (Cadre de Cohérence Technique).
Le socle installe la plateforme, la console la gère, les équipes métier la
consomment par les golden paths, et le travail atterrit en formation, puis
HP, puis prod. Le processus s'inscrit dans ses propres artefacts : les
décisions deviennent des ADR (`documentation-interne-socle`, forme Nygard,
en français), les programmes deviennent des issues parentes `[EPIC]` sur le
tracker console, et une PR est relue contre son ticket, son epic et sa trace
documentaire aval. Aiguiller une requête dans ce vocabulaire ; ne jamais le
traduire hors de lui.

## Quand l'utiliser

- Toute nouvelle requête nommant un dépôt, un env, une formation ou une
  carte cloud-pi-native, sans skill déjà engagé dessus.
- Une requête ambiguë entre « répondre », « corriger » et « balayer » — les
  axes forcent le choix.
- Hors périmètre : le travail déjà dans une unité en cours — le skill
  propriétaire possède ses conditions d'arrêt et son re-scoping.

## Procédure

### 1. Sonder la surface de preuve

Un appel, avant classification : où la preuve vivrait-elle ?

| Surface | Sonde |
| --- | --- |
| Intégration live ou formation HP | `dso-console-probing` (logs, DB, Keycloak) |
| Code du dépôt | état du checkout, tête de `main@origin` |
| Métadonnées (issue, PR, board, discussion) | lecture `gh api` de l'item live |
| Infra socle (realm, certs, secrets) | contexte nishir, lecture seule |

Fait quand la surface est nommée et sondée. Une preuve inaccessible est
`BLOCKED: <req> — <evidence> — <recovery>` selon `cpn-dev`, jamais un
aiguillage sur du récit.

### 2. Périmètre — S

La ligne correspondante la plus haute gagne quand plusieurs s'appliquent.

| | Périmètre | Skill propriétaire | Garde-fou avant toute édition |
| --- | --- | --- | --- |
| S1 | permissions, rôles, binding propriétaire | `cpn-dev` | le charger d'abord ; owner et member s'excluent mutuellement |
| S2 | code de module ou de feature console | `cpn-code-authoring` + `server-nestjs-module-conventions` | factories de test `makeXxx` |
| S3 | schéma DB, migration Prisma | `cpn-dev` | réversible ; jamais éditer une migration livrée |
| S4 | lancer la stack de test ou lire une CI rouge | `cpn-test` | une routine par couche, le wrapper pointe vers le propriétaire |
| S5 | socle : Keycloak, Authelia, sops | `keycloak-socle-ops`, `sops-*` | règles de decrypt-edit, intégrité MAC |
| S6 | helm-charts | PR fork vers `yorha-operator/helm-charts` | la CI reste `action_required` jusqu'à approbation du mainteneur |
| S7 | docs et ADR | `cpn-docs` | français ; ADR = forme Nygard |
| S8 | métadonnées, boards, notifications | famille `cpn-triage` | écritures additives uniquement |

### 3. Priorité — P, et le budget de temps — T

P fixe T ; aucune voie n'achète plus de temps qu'elle ne l'énumère.

| | Voie | Budget T | Forme |
| --- | --- | --- | --- |
| P0 | HP ou prod cassé | T1, cette session | correctif minimal vérifié ; le polish parqué en issue de dette ; pas de refactor dans le correctif |
| P1 | quelqu'un est bloqué : CI rouge, revue en attente | T2, une passe concentrée | cause racine, débloquer et atterrir, parquer le reste |
| P2 | requête normale | T3, garde-fous complets | e2e, revue, ledger N sur N |
| P3 | backfill, hygiène, curiosité | en lot | rejoint un sweep, n'interrompt jamais une voie plus chaude |

### 4. Taille — Z, et le cran de coordination

| | Rayon d'impact | Cran |
| --- | --- | --- |
| Z1 | un fichier ou endpoint | workspace jj unique, `surgical-patch` |
| Z2 | un module ou une feature | une unité avec garde-fous test et e2e |
| Z3 | le même changement à travers N modules : fichiers de constantes, les sept modules de services externes | fan-out `cpn-delegate` |
| Z4 | inter-dépôts : console + helm-charts + socle | séquencer le garde-fou le plus lent d'abord — la PR fork du chart — puis la PR console qui le cite |

Z3 et Z4 se déclarent à l'aiguillage, pas en cours d'unité : un sweep
trouvé en éditant un module relance cette étape et réémet.

### 5. Émettre le verdict

Une ligne : `S1/P1/T2/Z1 -> cpn-dev + cpn-code-authoring`. Puis exécuter le
skill propriétaire. Atterrir les incréments gated pendant que l'analyse est
encore ouverte : chaque garde-fou franchi devient un commit atterrissable,
pas une note.

## Pitfalls

- **Éditions adjacentes aux permissions sans S1 chargé.** Les signaux de
  conflit Harbor diffèrent par endpoint ; les constantes mortes cachent des
  tiers de rôles inachevés. Le skill d'architecture est le garde-fou, pas
  une suggestion.
- **P0 traité comme P2.** Refactorer dans un correctif d'incident gonfle le
  rayon d'impact ; l'issue de dette est le parking.
- **Inversion de profondeur.** L'investigation coule selon P, pas selon
  l'intérêt : une question P3 ne prime jamais sur un P1 en attente.
- **Push direct sur helm-charts.** Aucun droit de push ; la PR fork est
  l'unique voie, et sa CI `action_required` est attendue, pas un échec à
  poller.
- **Mauvais cran.** Un Z3 exécuté à la main en série, ou un swarm engendré
  pour un Z1 : le cran est le minimum qui convient, d'une manière ou d'une
  autre.
- **Escalade de périmètre en cours d'unité** sans réémettre le verdict ; un
  S ou Z changé relance les étapes 2-4.

## Vérification

- Le verdict nomme les quatre axes et exactement un skill propriétaire.
- Le skill propriétaire a été chargé via `skill_view` avant toute écriture.
- La preuve de sonde est capturée en commande et sortie, pas en récit.
- Les sondes `gh api user --jq .login` et droit de push passent toujours
  selon `cpn-dev`.

Charger `references/coherence.md` avant de refuser un module pour cause de
décohérence : le garde-fou complet, la surface de traduction et la borne du
point d'équilibre, avec les motifs.

## Voir aussi

- `cpn-dev` — la carte de la famille et la doctrine où cet arbre aiguille.
- `cpn-triage` — quand le verdict est diagnostiquer, sans correctif encore.
- `dso-console-probing` — la sonde d'environnement live sur laquelle
  s'appuie l'étape 1.
- `cpn-dev` — les faits durables (architecture, migrations, e2e) que chaque
  aiguillage S1 charge.
- `cpn-test` — le wrapper de stack de test ; sa routine de lecture d'échec
  cite `cpn-dev` pour le détail profond.
