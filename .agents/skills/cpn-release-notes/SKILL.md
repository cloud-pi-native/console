---
name: cpn-release-notes
description: Use when preparing, updating, or reviewing a human-readable dso-console release note for an RC or stable release.
license: Apache-2.0
metadata:
  version: '2.2.0'
---

# Notes de release console

Produire une note française, orientée utilisateur, à partir de preuves
vérifiables. Le milestone énonce le périmètre voulu ; l'intervalle Git du
tag candidat prouve la livraison.

Invariants de sûreté : n'écrire rien tant que l'utilisateur n'a pas
approuvé l'aperçu complet. Un tag candidat contenant `-rc` porte toujours
`status: draft` ; seul un tag stable peut utiliser `status: published`.
Ne jamais publier le message Release ou Mattermost. Le fichier Mattermost
n'est qu'un artefact copier-coller et ne change jamais le statut de
release. Si une approbation requise manque, ne pas générer de fichiers ni
proposer de commandes de publication ; demander la décision manquante et
s'arrêter. En particulier, ne jamais mettre `published` pour un tag `-rc`,
même sous pression d'échéance. Si la Release exacte du tag candidat manque,
ne pas substituer ni éditer une autre Release ; rapporter le blocage et
arrêter cette mutation. Pour chaque changement fonctionnel hors milestone,
poser une question d'inclusion oui/non directe et attendre sa réponse avant
de l'ajouter à la note ou au fichier Mattermost.

## Procédure

### 1. Collecter et vérifier

Accepter une seule requête contenant les valeurs et décisions connues. Ne
pas redemander une information que l'utilisateur a explicitement fournie ou
confirmée. Vérifier chaque valeur fournie contre les preuves du dépôt ;
une entrée utilisateur n'est pas la preuve qu'un tag, un milestone, une
Release ou un diff Helm existe. Ne poser qu'une seule question ciblée,
seulement pour la première valeur requise manquante ou contradictoire, en
préservant cet ordre quand plusieurs manquent : cible stable (`X.Y.Z`),
tag candidat (`vX.Y.Z-rc*` ou `vX.Y.Z`), milestone exact intitulé `X.Y.Z`.

Une requête complète peut utiliser cette forme compacte :

```text
Version stable: 9.28.0
Tag candidat: v9.28.0-rc
Milestone exact « 9.28.0 » : confirmé
Chart: version 2.4.48 approuvée si le diff confirme appVersion=v9.28.0-rc
Changements fonctionnels hors milestone: exclure (ou décisions explicites par ticket)
Publication/envoi: aucun
```

Exécuter `git fetch --tags origin` ; le tag stable précédent ouvre
l'intervalle. Un tag ou milestone manquant est un bloqueur : ne pas
deviner. Localiser la GitHub Release existante du tag candidat ; une
release manquante ou incohérente bloque la mise à jour de sa description.

Localiser la MR Helm `dso-console` générée pour le tag candidat. Si plus
d'une MR correspond, demander son URL. Lire son diff de chart :
`appVersion` doit égaler le tag candidat. Pour une RC, `appVersion` reste
égal au tag candidat RC ; la cible stable identifie la ligne de release et
ne doit pas remplacer ce tag dans `appVersion`. La `version` du chart doit
partager la version de base cible. Si l'utilisateur a fourni une approbation
de version de chart conditionnée à ce diff et que le diff vérifié
correspond, l'accepter sans redemander. Ne pas demander de reconfirmer une
condition que la preuve fournie montre explicitement remplie. S'il ne
reste aucune décision requise, l'énoncer clairement au lieu d'inventer une
demande de confirmation. Par exemple, quand la valeur de chart approuvée
correspond au diff de MR vérifié, dire qu'elle est confirmée et passer à
l'aperçu. Sinon proposer la `version` de chart vérifiée et exiger une
confirmation explicite. Ne jamais remplacer en silence une version fournie
ou approuvée quand le diff contredit ; s'arrêter et demander comment
résoudre la contradiction.
Une RC utilise sa propre MR Helm ; ne remplacer ces valeurs qu'une fois la
MR Helm stable existante.

### 2. Réconcilier avant la rédaction

Lire [le contrat de sortie](references/output-format.md). Comparer les
commits fonctionnels et les MR fusionnées de l'intervalle candidat aux
tickets du milestone. Classer toute preuve comme : livrée et attribuée ;
planifiée mais non livrée ; livraison hors milestone ou au mauvais ;
rattachement tardif au milestone depuis avant le tag stable précédent ;
ou exclusion technique.

Seuls les items livrés et attribués entrent automatiquement dans la
source. Ne jamais prétendre livré un travail planifié ou rattaché tard.
Lister toutes les autres catégories dans l'audit séparé. Exclure par défaut
les changements fonctionnels hors milestone quand la requête le dit.
Sinon demander une décision d'inclusion oui/non explicite pour chacun avant
de l'ajouter à la source ou à l'aperçu Mattermost.

### 3. Expliquer les changements et vérifier la documentation

Écrire pour un arrivant qui ne possède que la documentation produit et
cette note, pas les tickets ni les commits. Grouper les changements par
usage ou audience (équipes projet, administration socle, opérations). Pour
chaque entrée, expliquer la situation, le changement concret et son effet ;
garder le lien de ticket comme preuve, pas comme substitut de
l'explication. Ne pas transformer un détail d'implémentation ou le résultat
voulu d'un ticket en bénéfice utilisateur non prouvé.

Utiliser **socle**, pas *plateforme*, dans la prose éditoriale ; préserver
les libellés exacts d'interfaces et de rôles comme « Sécurité Plateforme ».
Expliquer le reprovisionnement comme la remise des ressources en conformité
avec leur **configuration déclarative**, qui décrit leur état attendu.
Distinguer les permissions de consultation d'un rôle préconfiguré dont la
définition n'est pas éditable ; ne pas inférer que ses membres ne peuvent
être gérés ni figer le comportement futur du rôle.

Pour chaque entrée de changement public, inclure un lien de documentation
direct et pertinent sur `https://cloud-pi-native.fr/` (ancre de section
quand utile), plus son lien de ticket ou PR. Lire la page et comparer son
contenu au comportement livré : une réponse HTTP réussie seule n'est pas la
preuve d'une documentation adéquate. Appliquer cela à la source, à la
description GitHub et aux entrées Mattermost résumées. Lire [le contrat
Mattermost](references/mattermost.md) pour ce rendu.

Exposer dans l'audit toute explication manquante, incomplète ou obsolète,
avec le changement affecté, la page ou le périmètre de recherche,
l'information manquante et la correction attendue. Ne pas classer l'absence
d'explication d'un chemin bug/échec exceptionnel comme un manque de
documentation en soi : exiger un suivi quand les utilisateurs ont besoin
d'instructions durables pour utiliser le comportement ou compléter une
procédure opérationnelle. Distinguer une source inaccessible/non vérifiée
d'une documentation confirmée manquante : la marquer « Documentation non
vérifiée », pas un manque de contenu prouvé. Ne jamais inventer un lien,
substituer la page d'accueil, ni exempter un changement en silence.
Présenter les manques confirmés explicitement avant l'approbation du
contenu et demander une décision de correction ; les garder ouverts tant
que le contenu corrigé n'a pas été vérifié. Rapporter un manque ne le
résout pas. Ne pas prétendre une documentation complète tant qu'un manque
est ouvert. Ne pas créer d'issues de documentation ni éditer un autre dépôt
sans périmètre autorisé séparé.

### 4. Rendre les actions requises impossibles à manquer

Confronter les conséquences de mise à jour aux changements livrés et à la
documentation. Quand une intervention est requise, placer
**⚠️ Actions requises pour la mise à jour** avant les objectifs et les
changements dans tout rendu public, y compris Mattermost. Pour chaque
action, énoncer qui est affecté et sous quelles conditions, les étapes
exactes, quand agir (avant/après la mise à jour ou avant une opération
nommée), la conséquence de l'inaction, et un lien direct vers la procédure
vérifiée. Une annonce courte doit retenir toutes ces instructions ; jamais
les enterrer dans un ticket ou un lien seul.

Si aucune intervention utilisateur n'est requise, omettre entièrement la
section d'actions et ne pas ajouter de phrase de réassurance « aucune
action nécessaire ». Si des conséquences ou étapes sont incertaines, les
marquer **Actions à clarifier** en tête de l'aperçu et dans l'audit,
demander les faits manquants, et ne pas présenter la note comme prête à la
validation. Ne jamais inventer une procédure ni inférer l'absence d'action
d'une preuve manquante.

### 5. Prévisualiser, préserver, puis écrire

Lire `CHANGELOGS/<stable>.md` quand il existe. Citer sa prose éditoriale
dans un aperçu `Corrections éditoriales préservées` et la garder verbatim
à son emplacement existant ; elle ne doit pas apparaître comme ligne de
diff supprimée. Présenter les diffs source et audit, le rendu Mattermost et
son fichier temporaire proposé
`/tmp/dso-console-<stable>.mattermost.md`, plus la description GitHub
Release proposée. Demander la confirmation de la version Helm, des
inclusions exceptionnelles, des décisions de correction documentaire et de
tout le contenu proposé avant d'écrire. C'est un garde-fou dur : l'urgence
ou une demande de sauter les questions n'autorise jamais des écritures ou
des changements externes sans cette confirmation. Tant que ce n'est pas
confirmé, ne fournir que des aperçus.

Après validation explicite, mettre à jour `CHANGELOGS/<stable>.md` et
`CHANGELOGS/<stable>.anomalies.md` ; écrire le rendu Mattermost dans
`/tmp/dso-console-<stable>.mattermost.md`, hors du dépôt, et rapporter ce
chemin exact pour copier-coller. Ne jamais ranger le rendu Mattermost sous
`CHANGELOGS/` ni un autre chemin de dépôt. Utiliser `draft` pour une RC et
`published` pour le tag stable. Ne jamais publier la Release ni poster le
message Mattermost ; fournir le fichier pour copier-coller manuel
seulement. Mettre à jour la description de la GitHub Release existante du
tag candidat avec le contenu source approuvé, hors son frontmatter YAML.
Vérifier d'abord l'URL de release et le tag ; ne changer que sa
description, en préservant son état draft/prerelease. Ne pas publier la
release, envoyer un webhook, modifier d'autre contenu GitHub, ni écraser
du texte éditorial sans approbation explicite.

## Pitfalls

- Un rôle à définition non éditable n'implique pas des permissions en
  lecture seule ; nommer les deux propriétés séparément quand la preuve les
  soutient.
- Une page joignable n'est pas forcément une documentation à jour ; un
  timeout n'est pas la preuve qu'une page manque. Ni un lien générique ni
  une entrée d'audit ne comblent un manque : vérifier l'explication corrigée
  avant de le fermer.
- Des instructions de migration enfouies dans les changements ou omises de
  Mattermost sont des avertissements inefficaces. Garder les instructions
  actionnables en tête de chaque format.
- Les sections d'actions vides et les phrases « aucune action nécessaire »
  ajoutent du bruit ; des conséquences de mise à jour inconnues exigent une
  clarification, pas de la réassurance.
- Ne pas demander aux utilisateurs de reconfirmer une valeur fournie ou une
  condition d'approbation que les preuves du dépôt vérifient déjà ;
  rapporter la vérification et continuer.
