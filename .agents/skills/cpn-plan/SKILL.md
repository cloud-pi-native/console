---
name: cpn-plan
description:
  "Use when planning a milestone from a goal: converge the direction,
  decompose into dependency-ordered units, fill the milestone with triaged,
  boarded issues and delivery dependencies."
license: Apache-2.0
metadata:
  version: '1.2.0'
---

# Planification de milestone

Stratégie au-dessus de la boucle d'exécution : transformer un but en
milestone rempli — issues triées, boardées, dépendances posées. Ce lot
prépare la livraison sans engager d'issues dans une itération. La création
d'issue est `cpn-issue`, le remplissage des
champs `cpn-triage`, les cartes et le champ Status `cpn-project`, le cycle
d'exécution `cpn-dev` ; ce skill possède la décomposition, l'ordre et le
remplissage du milestone, pas leur mécanique.

## Prérequis

- But convergé : la discussion est close (`cpn-discussion`) ou le but est
  énoncé par l'utilisateur comme un fait.
- `gh` authentifié avec accès en écriture, vérifié :

```bash
gh api user --jq .login # authentifié
gh api repos/cloud-pi-native/console --jq .viewerPermission # write
```

Un prérequis manquant est un blocage signalé, jamais un contournement
silencieux.

## Procédure

### 1. Converger le but

Direction non convergée → `cpn-discussion` d'abord ; des unités coupées
avant la convergence sont à recouper. Convergé = RFC close ou but énoncé
comme un fait.

### 2. Décomposer en unités

Trois règles mesurables lient le garde-fou : (a) plafond de matrice de
traduction — un plan ajoutant une unité que deux unités existantes ou
plus doivent traduire est redécoupé ; (b) discipline de transition —
un plan porte au plus UNE transition de paradigme inachevée, ouvrir la
seconde avant que la première ne soit intégrée est refusé ; (c)
garde-fou anti cercle vicieux — avant de planifier du nettoyage, lire
le milestone et le board pour un nettoyage antérieur de la même zone :
s'il existe inachevé, le plan l'ACHÈVE (périmètre frontal) au lieu
d'ouvrir un passage parallèle.

 Une unité = une issue : complète en une passe `cpn-dev`. Identifier d'abord
 le chemin minimal qui atteint le but, manuel s'il suffit. Distinguer les
 unités indispensables des améliorations facultatives : elles peuvent rester
 visibles dans l'Épic, mais hors du lot de livraison par défaut ; ne pas en
 faire des bloqueurs du chemin manuel.

 Pour chaque unité, ne poser une dépendance que si, sans elle, le résultat de
 cette unité ne peut pas être livré. Un ticket d'intégration peut dépendre de
 l'outillage qu'il utilise sans que la livraison manuelle en dépende. Marquer
 les unités indépendantes : elles forment les groupes de fan-out que la
 boucle routera ensemble. Couper le superflu : toute unité non requise pour
 atteindre le but sort du lot ; elle sera replanifiée quand elle deviendra
 réelle.

Si les unités concourent à un résultat commun qui mérite son propre
suivi, proposer une [Épic / issue
parente](../cpn-issue/SKILL.md#épic--issue-parente). Un milestone n’en exige
pas. Distinguer le cadrage encore nécessaire des unités d’exécution dont la
direction est validée.

### 3. Présenter la table et attendre

Table : unité, indispensable ou facultative, dépend de, groupe de fan-out.
Si une Épic est proposée, indiquer son périmètre et les unités à lui rattacher.
Si un schéma est utile, distinguer l’ordre du parcours des blocages entre
tickets ; identifier chaque étape à livrer par son ticket ou « à cadrer ».
Ouvrir les issues est un lot gated : aucune écriture avant approbation
explicite de la table.

### 4. Remplir le milestone

Milestone nommé par l'utilisateur → l'utiliser. Sinon en créer un selon la
convention du dépôt — capacité → prochaine mineure ou majeure ; un défaut
prend le plus haut patch ouvert de la ligne mineure courante :

```bash
# payload.json : {"title": "<version>", "state": "open",
#                 "description": "<but en une ligne>"} — pas de due_on
gh api repos/cloud-pi-native/console/milestones --input payload.json
gh api repos/cloud-pi-native/console/milestones --jq '.[].title' # relecture
```

Pas de `due_on` sans échéance réelle énoncée : une date est un engagement,
jamais inventée pour remplir un champ.

### 5. Ouvrir et trier chaque issue

Créer via `cpn-issue` (formulaire français, critères d'acceptation
observables), puis renseigner les champs via `cpn-triage` en lui passant
le milestone résolu. Poser les dépendances sur les issues, pas seulement
dans la prose du plan. Si une Épic a été approuvée, la créer ou la
réutiliser et vérifier les liens natifs des unités selon `cpn-issue`.

### 6. Vérifier les cartes et rendre compte

Vérifier l'initialisation Socle de chaque nouvelle issue (Épic et
sous-tickets compris) selon `cpn-project`. Les issues réutilisées ne sont
pas réinitialisées. Rapporter le milestone, les unités, les dépendances,
les valeurs relues et les blocages. Ne pas promouvoir les nouvelles
issues à `To do`, leur affecter une itération ni les transmettre à
`cpn-iterate` : l'approbation du lot de création n'est pas la décision
distincte de planification d'une itération (`cpn-project`).

## Pitfalls

- **Restater les enfants.** Forme d'issue, champs de triage, cartes et
  boucle appartiennent à leurs skills ; un wrapper qui les ré-enseigne
  dérive le jour où un enfant change.
- **Ledger semé trop mince.** Une issue qui atterrit sans éléments
  command-décidables reporte sa convergence dans la boucle — l'endroit le
  plus coûteux pour la trancher.
- **Ordre de dépendance perdu.** Un ordre énoncé seulement dans le rapport
  de plan disparaît à la session suivante ; le triage l'écrit sur les
  issues.
- **Planifier un but non convergé.** Le garde-fou RFC coûte moins cher que
  recouper le lot d'unités après un changement de direction.
- **Inventer une échéance.** Le milestone porte une date seulement si une
  échéance réelle existe ; un champ vide est honnête.

## Vérification

```bash
gh api repos/cloud-pi-native/console/milestones --jq '.[].title'
gh issue list -R cloud-pi-native/console --json number,milestone \
  --jq '.[] | select(.milestone.title == "<version>") | .number'
# plus la relecture Socle de cpn-project pour chaque nouvelle issue
```

Fini quand chaque unité approuvée est ouverte et triée sur le milestone,
les dépendances et liens natifs sont vérifiés, et chaque nouvelle issue
est confirmée dans le Backlog du PI courant, sans affectation à `PI`.
