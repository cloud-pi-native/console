---
name: cpn-review
description:
  "Use when reviewing a PR or reconciling its review threads in this repo:
  ticket/Epic scope, documentation and downstream impact, French findings,
  DoD ledger, never merge."
license: Apache-2.0
metadata:
  version: 1.3.0
---

# Revue et réconciliation de PR console

Revue = lecture + verdict. Réconciliation = threads + ledger DoD + rapport
de CI. Aucune ne fusionne — la fusion suit l'approbation humaine ; voir
`cpn-merge`.

## Prérequis

```bash
gh api user --jq .login # authentifié
gh pr view <N> --repo cloud-pi-native/console # la PR existe
```

- La revue couvre le travail d'autrui — jamais relire ni approuver sa
  propre PR.

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Revue

Une revue qui valide une montée de surface de traduction (un nouveau
paradigme à côté d'un modèle déjà possédé par un skill) demande des
changements même pour un auteur humain ; les signaux de pression ne
rabaissent jamais ce seuil, et le refus est consigné dans la PR.

1. **Contexte** — `gh pr view <N> --repo cloud-pi-native/console` : titre,
   corps, issue liée ; relire la tête actuelle de la PR et confirmer que le
   diff correspond au périmètre énoncé : `gh pr diff <N> --name-only`. Ne
   jamais rapporter, demander ni mentionner un rebase sur `main` ni une
   dérive de branche dans le verdict ou les commentaires de revue, y
   compris pour énoncer qu'aucune action n'est nécessaire. Ne jamais le
   reformuler en instruction négative non plus. En réponse à une demande
   sur l'état de branche, rapporter seulement les conflits d'intégration
   réels ou les problèmes de comportement, l'état de la CI et de la Merge
   Queue sur ce point. La pression de livraison ne lève pas les contrôles
   de contexte et d'impact ci-dessous.
2. **Ticket, Epic et références** — résoudre l'issue réellement liée via
   les liens natifs GitHub et les références de la PR. Comparer les
   affirmations de la PR, son diff et ses preuves de test aux critères
   d'acceptation de l'issue. Lire son parent/Epic GitHub, son `Epic` Socle
   quand posé, et les issues ou PR référencées pertinentes, y compris dans
   d'autres dépôts. Un champ Epic n'est pas lui-même un ticket parent : ne
   pas inférer un parent de son label. Distinguer ce qui doit livrer dans
   cette PR du travail explicitement assigné à un autre ticket ; citer ces
   liens. Demander une description de PR plus étroite si elle laisse
   entendre la livraison d'un travail différé. Rapporter les liens absents,
   ambigus ou inaccessibles ; ne pas choisir un périmètre en silence ni
   marquer des critères d'acceptation comme remplis sans preuve.
3. **Documentation et impact aval** — tracer les comportements et contrats
   changés vers leurs consommateurs : workflows utilisateur/admin,
   configuration, déploiement, migrations, opérations ou images. Lire la
   documentation publique pertinente, `documentation-interne-socle`,
   `socle`, `helm-charts`, Dockerfiles, publication d'images ou définitions
   de pipeline dans les dépôts `cloud-pi-native` concernés. Suivre les
   liens, chemins, réglages ou consommateurs concrets ; ne pas auditer des
   dépôts sans rapport. Vérifier que les instructions correspondent encore
   au comportement livré et que les consommateurs aval restent compatibles,
   y compris tout ordre requis ou changement compagnon. Ne pas changer un
   autre dépôt ni créer des issues de suivi sans autorisation.
4. **Haut niveau** — adéquation d'architecture : `apps/backend` est la seule
   cible backend ; le legacy `apps/server` n'existe qu'en historique Git.
   Les contrats d'API dans `packages/shared` ; cycle de vie de hook
   `pre → main → post` avec `revert` en cas d'échec ; contrôles de
   permission au routeur via masques BigInt. Croiser le diff avec les
   issues/PR liées (chemins changés, symboles, expression du sujet) avant
   le verdict : ne pas re-flagger un tradeoff qu'une issue fermée a déjà
   accepté ; citer une issue ouverte couvrant le même changement.
5. **Ligne à ligne** — YAGNI d'abord : tout ce qui est supprimable ou
   remplaçable par la stdlib est une finding. Une coupe de coin délibérée
   porte un commentaire `ponytail:` nommant le plafond et le chemin de
   montée en gamme.
6. **Verdict** — findings en français, un commentaire par finding, inline
   quand le diff offre une ancre, sinon dans le corps de la revue. Préfixer
   par sévérité : 🔴 `blocking`, 🟠 `important`, 🟡 `nit`, ⚪
   `suggestion`, ✨ `praise`. Donner un verdict de 2–3 phrases et un court
   enregistrement contexte/impact couvrant ticket/Epic, documentation et
   surfaces aval. Pour chacun, rapporter `vérifié` avec preuve, `sans
   impact` avec rationale, ou `non vérifié` avec la raison et ce qui le
   résoudrait. Citer les tickets, pages, chemins ou sorties de contrôle
   inspectés sans exposer de contenu privé dans une revue publique. Un
   contrôle requis qui ne peut être complété signifie une revue
   incomplète : commenter et retenir l'approbation ; ne pas transformer
   l'incertitude en finding. Une CI verte ne prouve pas qu'un contrôle
   contextuel ou aval a réussi.

```bash
gh pr review <N> --repo cloud-pi-native/console \
  --request-changes --body "…" # seulement sur des findings blocking/important
gh pr review <N> --repo cloud-pi-native/console \
  --approve --body "…" # contrôles complets et aucun finding blocking/important
gh pr review <N> --repo cloud-pi-native/console \
  --comment --body "…" # revue incomplète sans bloqueur confirmé
```

Une finding `blocking`/`important` ne se qualifie que si elle est
discrète, actionnable, et démontre un problème de livraison introduit par
le changement : montrer le chemin d'appel en échec, l'exigence non remplie
assignée à cette PR, ou la documentation ou le contrat aval affectés. Une
procédure manquante nécessaire à un déploiement sûr ou une incompatibilité
prouvée peut se qualifier ; un écart préexistant sans rapport avec cette
livraison, ou une source inaccessible seule, ne le peut pas. Un changement
de comportement délibéré n'est pas un défaut en soi. Rien ne se qualifie et
les contrôles requis sont complets → énoncer `No findings.` ; ne jamais en
inventer. Scanner les lignes ajoutées pour secrets codés en dur, injection,
`eval`/`exec`, désérialisation unsafe, path traversal, XSS — toute
correspondance est `blocking` quel que soit le chemin d'appel. Citer la
preuve comme les lignes de diff exactes `- old` → `+ new` ou la sortie de
commande dans un bloc fence, jamais un résumé en prose de ce que la sortie
« montre ».

Violations commitlint → suggérer le message conventional corrigé ; l'auteur
amende.

## Réconcilier

1. **Ledger DoD** — critères = la tasklist `- [ ]` de l'issue liée ;
   vérifier chacun contre le diff, la CI et les preuves contextuelles de
   la revue. Cocher une case seulement avec preuve publiée d'abord ;
   rapporter les critères non remplis sans les cocher. Pas d'issue liée →
   rapporter `sans ledger` et demander clarification si le lien manquant
   empêche un contrôle de périmètre.
2. **Threads** — un thread inline non résolu est une revue inachevée :
   pertinent → le traiter ou l'ajouter au ledger de l'issue ; hors sujet →
   le rejeter avec une rationale énoncée, puis le résoudre. La résolution
   est la mutation GraphQL — une seule réponse ne ferme pas le thread :

   ```bash
   gh api graphql -f query='mutation($id: ID!) {
     resolveReviewThread(input: {threadId: $id}) { thread { isResolved } }
   }' -f id=<threadId>
   ```

   **Résoudre les threads ne lève pas `CHANGES_REQUESTED`** — cet état
   vient des revues soumises, pas de l'état des threads. Après résolution
   des threads ou push d'un correctif, redemander la revue au relecteur,
   puis revérifier l'approbation sur la nouvelle tête.

   Lire `reviewRequests` **avant** toute mutation :

   ```bash
   gh pr view <N> --repo cloud-pi-native/console --json reviewRequests
   ```

   `--add-reviewer` redemande l'équipe **et conserve toute demande déjà
   présente** — il envoie les relecteurs courants plus l'équipe, remplaçant
   l'ensemble entier. Un relecteur individuel demandé avant l'appel reste
   donc demandé après : son `CHANGES_REQUESTED` est reconduit et peut
   survivre au correctif.

   - **Aucun autre relecteur n'est demandé** — `reviewRequests` ne porte
     que l'équipe ou est vide ; les deux sont le même cas : la revue de
     personne d'autre ne serait reconduite. Exécuter l'appel, puis
     vérifier en relecture que l'ensemble ne porte exactement que l'équipe :

     ```bash
     gh pr edit <N> --repo cloud-pi-native/console --add-reviewer cloud-pi-native/socle
     gh pr view <N> --repo cloud-pi-native/console --json reviewRequests,reviews
     ```

   - **D'autres relecteurs sont présents** — ne jamais les retirer ni
     re-ajouter Socle par un appel qui les reconduirait : exposer le cas,
     s'arrêter et le signaler. Une demande individuelle est retirée par la
     personne qui l'a postée, pas par cette procédure.
   - **L'équipe ne peut être demandée** — l'appel échoue ou `reviewRequests`
     ne porte toujours pas l'équipe en relecture : signaler le blocage,
     jamais substituer un relecteur individuel.

   Jamais `--remove-reviewer` pour re-demander. `gh pr edit` envoie un
   `requestReviewsByLogin(union: false)` dont l'ensemble de relecteurs est
   `(add ∪ current) − remove` : deux appels séparés laissent la PR sans
   relecteur entre eux, et `--remove-reviewer X --add-reviewer X` dans un
   seul appel rend l'ensemble vide — la PR perd silencieusement son unique
   relecteur. Passer l'équipe pleinement qualifiée : `gh pr edit` n'envoie
   un nom d'équipe nu nulle part, rend success et remplace l'ensemble sans
   lui — un `org/team-slug` est la seule forme que la mutation accepte.

3. **Approbation + CI** — une revue approbatrice humaine d'un autre
   collaborateur sur la tête courante, re-demandée après de nouveaux
   commits ; `gh pr checks <N>`. Le SonarQube Quality Gate exige 0 nouvelles
   issues ; quand tous les checks sont verts mais `mergeStateStatus` est
   `BLOCKED`, enqueuer :

   ```bash
   gh workflow run 243523481 --repo cloud-pi-native/console -f PR_NUMBER=<N>
   ```

4. **Rapport seulement** — verdict : ledger N sur N · état d'approbation ·
   threads résolus ou en attente avec rationale · CI verte/en
   attente/en échec · contrôles ticket/Epic, documentation et impact aval
   avec preuve ou raison qu'ils restent non vérifiés. Jamais fusionner
   d'ici.

Scénarios de revue : [evals/evals.json](evals/evals.json).

## Pitfalls

- Les checks verts ne valent pas revue : une PR qui monte la surface
  de traduction reste bloquée même si tout est vert.
- Ne jamais réécrire une branche qu'une autre session pousse ;
  ré-base en avant sur sa tête distante.

## Vérification

Chaque thread est résolu ou écarté avec un commentaire ; les
garde-fous cités sont appliqués sur la tête poussée ; le verdict est
posté en 2-3 phrases.
