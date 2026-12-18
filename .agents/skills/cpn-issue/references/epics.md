# Épics et issues parentes

Extrait verbatim de SKILL.md. Charger quand le travail se structure en Épic et sous-issues natives (ouverture, rattachements GitHub, alignement d'Épics existantes).

## Épic / issue parente

Ouvrir une Épic seulement si plusieurs tickets livrables séparément
concourent à un résultat commun qui mérite son propre suivi. Un ticket
ordinaire suffit pour une seule unité. Ni le milestone de livraison ni le
champ `Epic` de Socle ne créent la relation parent–enfant.

1. **Épic.** Appliquer le parcours d’ouverture standard (dont Socle et
   triage). Indiquer le formulaire dédié [`EPIC.yml`](https://github.com/cloud-pi-native/.github/blob/HEAD/.github/ISSUE_TEMPLATE/EPIC.yml) (dépôt de profil de l'organisation, pas ce dépôt)
   dans toute proposition de création d’Épic, avec le titre
   `🌈 [EPIC] - <résultat>` et le label `epic` (le passer
   explicitement à `gh issue create --label epic` si le corps est fourni
   avec `--body-file`). Décrire le contexte, le besoin, le périmètre et la
   **Définition du fini** du résultat global. Garder les références utiles
   sans recopier les sous-issues en checklist. L’Épic n’est pas une unité
   exécutable à placer en `Ready` pour `cpn-iterate`. Le milestone d’un
   enfant n’est pas repris automatiquement sur l’Épic.
2. **Cadrage.** Selon le besoin, lier une décision d’architecture (ADR),
   des exigences produit (PRD) ou une réflexion de fond. Si ce cadrage
   demande du travail, le suivre dans un ticket enfant et y lier le
   livrable ; si le livrable existe déjà, le référencer dans l’Épic. Ne
   pas imposer les trois ni ouvrir le lot d’implémentation avant la
   décision sur la direction à suivre.
3. **Tickets de travail.** Ouvrir ou réutiliser les tickets nécessaires
   d’implémentation, de documentation et de campagne de recette (nouveauté
   ou non-régression). Les rattacher comme sous-issues natives GitHub ;
   poser séparément les dépendances (bloqueurs). Vérifier le parent de
   chaque ticket avant écriture : ne rien changer s’il est déjà rattaché
   à l’Épic, demander confirmation s’il a un autre parent, signaler un
   accès ou un état non vérifiable au lieu de forcer le rattachement.
4. **MR.** Rattacher la MR au ticket qu’elle réalise via `cpn-pr`, pas
   seulement à l’Épic. Si une campagne de recette ne change aucun fichier
   du dépôt, consigner sa preuve dans le ticket ou un compte rendu lié,
   sans créer de MR pour la forme.
5. **Clôture.** Appliquer la clôture délibérée ci-dessous à la définition
   du fini globale et citer les preuves. La fermeture de la dernière
   sous-issue ne suffit pas. Prendre [#3103 comme modèle](https://github.com/cloud-pi-native/console/issues/3103) :
   l’étude et la décision y sont le résultat attendu, pas la migration.

### Vérifier les rattachements GitHub

Relire le parent de l’enfant et la liste paginée de l’Épic. Utiliser
l’ID numérique de l’issue enfant, pas son numéro affiché ni son ID GraphQL.
Vérifier d’abord que l’enfant existe et est accessible : une erreur de
lecture ne prouve pas l’absence de parent. N’interpréter comme absence
que le `404` « No parent issue found » de l’endpoint `parent` pour un
enfant dont la lecture a réussi.

```bash
repo=cloud-pi-native/console
child_id=$(gh api "repos/$repo/issues/$child" --jq .id) # arrêter si échec
gh api "repos/$repo/issues/$child/parent" --jq .html_url
# Arrêter si la lecture est ambiguë ou si le parent diffère de l’Épic.
# Si le rattachement est autorisé et l’enfant n’a pas déjà un parent :
gh api --method POST "repos/$repo/issues/$epic/sub_issues" -F sub_issue_id="$child_id"
gh api "repos/$repo/issues/$epic/sub_issues" --paginate --jq '.[].html_url'
gh api "repos/$repo/issues/$child/parent" --jq .html_url
```

Comparer les URL complètes attendues à la relecture. Si l’enfant vit
ailleurs, utiliser son dépôt pour les lectures de l’enfant et de son
parent ; l’écriture reste sur le dépôt de l’Épic.

### Aligner des Épics existantes

Pour une passe de reprise, recenser les issues ouvertes et fermées dont
le titre contient `Epic` ou `Épic` sans distinction de casse. Ne pas
déduire le statut d’Épic du titre seul : lire le périmètre, les labels et
les relations natives. Soumettre le lot motivé (titre, label, corps,
relations ; cas inchangés ou ambigus) avant toute écriture. Préserver
l’état et les décisions historiques, puis relire chaque changement.
