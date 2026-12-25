# Épics et traçabilité du travail

## Quand ouvrir une Épic

Une Épic est une issue parente lorsque plusieurs tickets livrables séparément concourent à un résultat commun qui mérite son propre suivi. Garder un ticket ordinaire si une seule unité suffit. Un milestone regroupe du travail pour une livraison ; il ne rend pas l’Épic obligatoire. Le champ `Category` du Projet Socle détermine la ligne (swimlane) d’une carte dans le Kanban. Le renseigner ne rattache pas le ticket à une Épic : ce rattachement passe par les sous-issues natives de GitHub.

## Flux de travail

1. **Épic** : formuler le besoin, le résultat global, le périmètre et les critères permettant de vérifier ce résultat.
2. **Cadrage** : selon le besoin, rattacher un ADR (décision d’architecture), un PRD (exigences produit) ou une réflexion de fond. Si le cadrage nécessite du travail, le suivre dans un ticket enfant ; lier le livrable de cadrage à l’issue qui le porte ou à l’Épic s’il existe déjà. Ne pas imposer tous ces livrables, ni ouvrir des tickets d’implémentation pour une direction qui n’a pas été retenue.
3. **Travail** : créer ou réutiliser les tickets d’implémentation, de documentation et de campagne de recette (nouvelles fonctionnalités ou non-régression) nécessaires. Les rattacher via les sous-issues natives GitHub ; distinguer ce rattachement des liens de dépendance. Vérifier les relations après écriture et ne pas déplacer un ticket déjà rattaché sans confirmation.
4. **MR** : chaque MR est liée au ticket de travail qu’elle réalise, pas seulement à l’Épic. Une campagne de recette n’implique pas une MR si elle ne change aucun fichier du dépôt ; conserver alors ses preuves dans le ticket ou dans un compte rendu lié.
5. **Clôture** : vérifier la définition du fini de l’Épic contre les preuves et en rendre compte dans un commentaire. La fermeture de la dernière sous-issue ne suffit pas.

L’[Épic #3103](https://github.com/cloud-pi-native/console/issues/3103) sert de modèle : elle borne le travail à l’étude d’opportunité et à la décision de l’équipe, sans engager la migration. Elle a trois sous-issues natives et porte le label `epic`.

## Surfaces à modifier

- `.github/ISSUE_TEMPLATE/EPIC.yml` : formulaire français, titre `🌈 [EPIC] - `, label `epic` par défaut ; Contexte, Besoin et périmètre, Définition du fini obligatoires, Références facultatives. Ne pas recopier les sous-issues en checklist : les liens natifs sont la source de vérité.
- Skill [`cpn-issue`](https://github.com/cloud-pi-native/skills/tree/main/skills/software-development/cpn-issue) (dépôt cloud-pi-native/skills) : parcours de création, rattachement, vérification et clôture ; référence à #3103. Conserver le parcours standard Socle, PI et triage.
- Skill [`cpn-plan`](https://github.com/cloud-pi-native/skills/tree/main/skills/productivity/cpn-plan) (dépôt cloud-pi-native/skills) : renvoyer vers `cpn-issue` si le but justifie une Épic ; mettre les unités de travail sur le milestone et les rattacher à l’Épic sans traiter la méta-issue comme une unité exécutable.
- Skill [`cpn-triage`](https://github.com/cloud-pi-native/skills/tree/main/skills/software-development/cpn-triage) (dépôt cloud-pi-native/skills) : pour une issue déjà identifiée comme Épic par son label `epic` préexistant, retenir le formulaire dédié même si d’autres labels correspondent aussi à des formulaires. Le titre seul ne décide pas du reclassement.

## Vérification et reprise de l’existant

Vérifier le formulaire YAML, les renvois, le profil Agent Skills CPN et le diff. Comparer la version précédente et la version candidate des skills en contextes isolés : une Épic à créer avec cadrage et tickets de travail, un sujet qui tient dans une seule issue, et une Épic existante à examiner avec plusieurs labels et des rattachements à vérifier.

Après validation du standard, recenser les issues ouvertes et fermées dont le titre contient `Epic` ou `Épic` sans distinction de casse. Examiner le besoin, le périmètre, les labels et les relations natives de chaque candidate. Présenter les changements motivés (titre, label, corps, sous-issues) et les cas sans changement ou incertains. Attendre l’approbation du lot avant toute écriture GitHub. Préserver l’état des issues et leurs décisions historiques, puis vérifier chaque changement effectivement appliqué.
