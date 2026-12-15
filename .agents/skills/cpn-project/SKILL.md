---
name: cpn-project
description:
  "Use when boarding an issue or PR on the Socle project or setting its
  Status to the real phase: runtime resolution of the board and field ids,
  onboarding, transitions, drift audit."
license: Apache-2.0
metadata:
  version: '1.3.0'
---

# Cartes et statut sur le Projet Socle

Possède le boarding des issues et PR sur le Projet Socle et leur champ
**Status** : la phase réelle du travail, avancée une fois par transition,
remise en cause sur marche arrière, jamais devinée depuis une sortie
périmée — relire l'item avant d'agir. L'initialisation du backlog et la
promotion des issues sont décrites ici. Le champ Projet `Category` détermine
la swimlane dans le Kanban ; il ne crée ni ne remplace un lien natif à un
Epic parent. Les migrations PI et la cohérence
PI↔milestone sont `cpn-pi-transition` ; les autres métadonnées (type,
labels, assignee, milestone) sont `cpn-triage`.

## Prérequis

- `gh` authentifié ; `read:project` requis pour l'audit, `project` avant
  toute écriture — si absent, s'arrêter sans mutation et indiquer :

```bash
gh auth refresh -s read:project
gh auth refresh -s project
```

- Numéro du Projet confirmé pour la session (mécanique de confirmation :
  `cpn-pi-transition`).
- **Droits du compte actif sur le board.** La visibilité est scopée par
  identité sur `cloud-pi-native` : sous un compte sans accès board, les
  graphes projet, `issue.projectItems` et les nodes d'item renvoient
  `NOT_FOUND` ou vide — silencieusement, indiscernable d'une suppression
  réelle. Avant toute lecture ou écriture, vérifier que le compte actif
  dispose des droits nécessaires sur le Projet Socle (équipe Socle) :

```bash
gh api graphql -f query='
  query($owner:String!,$number:Int!){
    organization(login:$owner){ projectV2(number:$number){ viewerCanUpdate } }
  }' -f owner=cloud-pi-native -F number=<NUMÉRO>
```

Un contrôle qui échoue (`NOT_FOUND`, ou `viewerCanUpdate` à `false`) :
s'arrêter sans mutation et le signaler à l'équipe Socle. Ne jamais
conclure « supprimé » d'une réponse vide.

Un prérequis manquant est un blocage signalé, jamais un contournement
silencieux.

## À la création d'une issue ou d'une PR

Pour tout dépôt `cloud-pi-native`, l'ajout au Projet `Socle` est obligatoire. Résoudre le Projet (titre exact, résultat unique) avec `gh project list --owner cloud-pi-native`, vérifier les droits et découvrir les champs et options avec `gh project field-list`. Résoudre les ids à l'exécution. Pour les dates et ids d'itération, lire en GraphQL `ProjectV2IterationField.configuration.iterations` du champ visé ; l'itération courante est l'unique intervalle `[startDate, startDate + duration)` contenant la date du jour.

### Nouvelle issue : Backlog du PI courant

1. **Avant l'ouverture**, résoudre le `PI-Backlog` courant et l'option `Backlog` du champ Projet `Status`. En cas de cible absente, ambiguë ou inaccessible, signaler le blocage et ne pas ouvrir l'issue. Ne pas utiliser `PI`, le milestone, l'itération la plus proche ni le filtre de la vue `PI - Backlog` comme solution de repli. Si le filtre diverge, le signaler sans le modifier.
2. Après ouverture, retrouver ou ajouter la carte via l'URL complète de l'issue. Poser `PI-Backlog` avec `gh project item-edit --iteration-id` et `Status = Backlog` avec `--single-select-option-id`. Poser aussi `Category` avec `--single-select-option-id`, d'après le contenu et les options du champ ; si plusieurs options restent plausibles, demander confirmation sans deviner et ne pas annoncer une création conforme tant que `Category` n'est pas vérifiée. **Ne pas renseigner `PI`**, même si l'issue est déjà triée ou si la demande de création mentionne une itération. Si une automatisation a renseigné `PI` sur cette nouvelle carte, le vider avec `gh project item-edit --clear` ciblé sur ce champ.
3. Relire `projectItems` puis, sur la carte Socle, `PI-Backlog`, `Status`, `Category` et l'absence de valeur `PI`. Ne pas confondre le `Status` du Projet et le statut de planification de l'issue GitHub. Si une étape échoue après création, fournir l'URL, les valeurs confirmées et ce qui reste à faire ; en cas de timeout, relire avant de reprendre. Ne pas recréer l'issue ni annoncer une création conforme.

### Nouvelle PR

Utiliser le champ d'itération `PI`, pas `PI-Backlog`. Retenir l'itération explicitement demandée, sinon l'unique itération courante. Si la cible est absente ou ambiguë, signaler le blocage sans choisir l'itération la plus proche. Reprendre la valeur `Category` vérifiée sur la carte du ticket associé, ou la déduire du contenu de la PR parmi les options du champ `Category` ; demander confirmation en cas d'ambiguïté. Ajouter la carte si absente, poser `PI` avec `--iteration-id` et `Category` avec `--single-select-option-id`, puis relire `projectItems`, `PI`, `Category` et `Status`. Ne pas appliquer l'initialisation Backlog des issues aux PR. En cas d'échec, rapporter l'URL et l'action restante sans recréer la PR.

### Sortir une issue du Backlog pour exécution

Le triage complet est nécessaire, mais ne vaut pas planification. Pour passer à la phase `Ready` (`To do` sur Socle) ou affecter une itération dans `PI`, exiger une décision distincte, explicite et visible de l'équipe Socle identifiant les tickets et l'itération cible, par exemple un compte rendu de planification lié. Une demande de création, l'approbation d'un lot, un milestone ou un triage complet ne remplacent pas cette décision. Ne pas promouvoir les nouvelles issues dans l'opération qui les crée. Une fois la décision vérifiée, poser les valeurs approuvées et les relire ; appliquer aussi le gate des mutations en lot si nécessaire.

L'initialisation ne s'applique pas rétroactivement aux issues existantes. En triage, signaler les écarts et ne corriger que les valeurs vides et déterminables, sans promotion implicite. Ne pas modifier un `PI` existant hors du parcours approuvé de planification ou de migration.

## Carte des phases

Les noms de colonnes diffèrent par board ; les phases sont les mêmes.
Avancer sur le signal, remonter sur marche arrière :

| Carte  | Phase  | Signal qui déclenche le mouvement                          |
| ------ | ------ | ----------------------------------------------------------- |
| Issue  | Backlog | issue créée, même triée, en attente de planification |
| Issue  | Ready  | triage complet et décision distincte de l'équipe Socle |
| Issue  | Active | worktree d'isolation créé pour sa correction (`cpn-delegate`) |
| Issue  | Done   | issue fermée délibérément, ledger N sur N                   |
| PR     | Active | PR ouverte depuis la worktree d'isolation                   |
| PR     | Review | PR sortie du brouillon et revue demandée                    |
| PR     | Done   | PR fusionnée (rebase via la merge queue sur `main`)         |
| Toute  | Parked | rationale explicite requise                                 |

Le signal `Review` part une fois, quand la PR n'est plus en brouillon et
que la revue est demandée — pas à chaque push de branche. La carte d'une PR
fusionnée ne retourne pas en backlog quand
l'issue qui l'a enfantée reste ouverte pour du follow-up : cette issue a sa
propre carte.

## Découverte du vocabulaire (par board, à chaque usage)

L'id du champ Status et les ids des options sont **par board** — jamais
codés en dur. Résoudre avant chaque édition :

```bash
gh project field-list <NUMÉRO> --owner cloud-pi-native --format json \
  --jq '.fields[] | select(.name == "Status")'
```

Lire `.id` et `options[].id`/`options[].name` ; la carte des phases dit
quelle option le mouvement suivant vise.

## Procédure

### 1. Résoudre l'item

Le Projet Socle couvre plusieurs dépôts — un numéro seul est ambigu, et la
pagination ne garantit rien sur un board de plusieurs milliers d'items.
Résoudre la carte depuis l'issue/PR elle-même, jamais par scan du board :

```bash
gh api graphql -f query='
  query($owner:String!,$repo:String!,$num:Int!){
    repository(owner:$owner,name:$repo){
      issueOrPullRequest(number:$num){
        ... on Issue       { projectItems(first:100){nodes{id project{number title}}}}
        ... on PullRequest { projectItems(first:100){nodes{id project{number title}}}}
      }
    }
  }' -f owner=cloud-pi-native -f repo=<DÉPÔT> -F num=<N>
```

Filtrer sur `project.number` du Projet Socle, exiger **exactement une**
correspondance — le même numéro existe dans plusieurs dépôts, un scan
`item-list --jq '.items[] | select(.content.number == <N>)'` peut rendre la
carte d'un autre dépôt, et un board tronqué la fait passer pour absente.

Absent du résultat = carte non boardée → étape 2.

### 2. Boarder si absent

```bash
gh project item-add <NUMÉRO> --owner cloud-pi-native \
  --url https://github.com/cloud-pi-native/console/issues/<N>
# PR : même commande avec l'URL de la PR ; content.type les distingue
```

L'ajout au Projet ne dépend pas du triage. Le triage (`cpn-triage`) est le garde-fou pour passer l'issue à `Ready`, pas pour l'ajouter au projet.

### 3. Poser Status sur la phase réelle

```bash
gh project item-edit --id <ITEM_ID> --project-id <PROJECT_NODE_ID> \
  --field-id <STATUS_FIELD_ID> --single-select-option-id <OPTION_ID>
```

Les ids viennent de la découverte de vocabulaire. Lire la phase depuis
l'état réel — ledger de l'issue, revues, état de merge — jamais depuis la
dernière commande lancée : `gh pr view <N> --json state,mergedAt` décide
`Done`.

### 4. Relire

Par l'id d'item résolu à l'étape 1 — un `fieldValueByName` à `null` = statut
non posé :

```bash
gh api graphql -f query='
  query($id:ID!){
    node(id:$id){
      ... on ProjectV2Item {
        fieldValueByName(name:"Status"){
          ... on ProjectV2ItemFieldSingleSelectValue { name }
        }
      }
    }
  }' -f id=<ITEM_ID>
```

Le statut imprimé égale la colonne visée, sinon le mouvement n'a pas eu
lieu. Si la sélection inline échoue sur ce type, sonder d'abord son
`__typename` (`fieldValueByName(name:"Status"){ __typename }`) — ici
`ProjectV2ItemFieldSingleSelectValue` — puis sélectionner sur ce type :
deviner deux fois sans introspection coûte deux allers-retours pour rien.

## Garde-fou des mutations en lot

Un lot d'écritures Projects V2 est gated, pas tiré. Avant toute édition en
série : table complète — item, champ, valeur actuelle, valeur cible — et
approbation explicite de cette table. « Déplace-les tous » ou « corrige les
anomalies » ne vaut pas approbation ; une correction d'item fermé figure
individuellement dans la table validée. Écrire uniquement les champs
approuvés, relire chaque cible (étape 4), rapporter la dérive résiduelle.
Une erreur API mid-lot arrête la phase : rapporter les mutations confirmées,
ré-obtenir l'approbation pour le reste — jamais rejouer le lot aveuglément.
Une écriture en timeout peut avoir été commitée côté serveur : relire
l'item avant de la re-proposer.

## Pitfalls

- `gh project list --org` n'existe pas — le Projet Socle appartient à
  l'org `cloud-pi-native` : passer `--owner cloud-pi-native`.
- **Les ids d'items sont scopés par projet.** Jamais réutiliser un id
  résolu sur un autre board.
- **Ids de champs/options ≠ noms, et par board.** Les résoudre en direct ;
  un codage en dur pourrit au premier renommage de colonne.
- `item-delete` en script exige le numéro de projet positionnel plus
  `--owner` — manquer l'un des deux et il refuse.
- **Sortie périmée ment après merge.** Les lignes de succès de merge ne
  prouvent rien ; passer à `Done` seulement après relecture de
  `gh pr view <N> --json state,mergedAt`.
- Une carte sur un autre board que celui de son contexte est mal classée :
  re-résoudre, puis `item-delete` + re-add.
- **`gh project item-list` brûle le budget GraphQL horaire.** Sur un board de
  plusieurs milliers d'items, un listing en masse consomme assez du quota
  horaire pour que la relecture de vérification, la même heure, trébuche sur
  le limiteur. Relire une seule carte depuis l'id d'item gardé dans la
  réponse de `item-add` — une requête node, aucun listing. Ce chemin demande
  encore du budget : pool horaire épuisé, même une requête single-node est
  limitée — attendre le reset, puis relire.

## Vérification

```bash
gh api graphql -f query='
  query($id:ID!){
    node(id:$id){
      ... on ProjectV2Item {
        fieldValueByName(name:"Status"){
          ... on ProjectV2ItemFieldSingleSelectValue { name }
        }
      }
    }
  }' -f id=<ITEM_ID>
```
