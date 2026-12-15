---
name: cpn-release-notes
description: Use when preparing, updating, or reviewing a human-readable dso-console release note for an RC or stable release.
license: Apache-2.0
metadata:
  version: '3.0.0'
---

 # Console release notes
 
 Produce a French, user-facing note from verifiable evidence. The milestone
states the intended scope; the candidate Git range proves delivery. For the
regular RC/stable cycle from 10.0.0, follow the [Console release procedure](../../../RELEASE.md):
prepare before the tag and verify the frozen result after it. Do not republish
older tags to apply this process retroactively.
 
 Safety invariants: write nothing until the user approves the complete preview.
 A candidate tag containing `-rc` always has `status: draft`; only a stable tag
 may use `status: published`. Never publish the Release or Mattermost message.
 The Mattermost file is only a copy-paste artifact and never changes release
 status. If any required approval is missing, do not generate files or propose
 publication commands; ask for the missing decision and stop. In particular,
never set `published` for an `-rc` tag, even under deadline pressure. After the
tag, if its GitHub Release is missing, do not substitute or edit another
Release; report the blocker. For each unmilestoned
 functional change, ask a direct yes/no inclusion question and wait for its
 answer before adding it to the note or Mattermost file.
 
 ## Collect and verify
 
 Accept a single request containing any known values and decisions. Do not ask
 again for information the user explicitly supplied or confirmed. Verify every
 supplied value against repository evidence; user input is not proof that a tag,
milestone or Release exists. Ask one focused question only for the
 first missing or contradictory required value, preserving this order when
 several are missing: stable target (`X.Y.Z`), candidate tag
 (`vX.Y.Z-rc*` or `vX.Y.Z`), exact milestone titled `X.Y.Z`.
 
 A complete request may use this compact form:

```text
Version stable: 9.28.0
Tag candidat: v9.28.0-rc
Milestone exact « 9.28.0 » : confirmé
Changements fonctionnels hors milestone: exclure (ou décisions explicites par ticket)
Publication/envoi: aucun
```

Exécuter `git fetch --tags origin` ; le tag stable précédent ouvre
l'intervalle. Un tag ou milestone manquant est un bloqueur : ne pas
deviner. Localiser la GitHub Release existante du tag candidat ; une
release manquante ou incohérente bloque la mise à jour de sa description.

Do not request or record Helm chart versions or merge request evidence in the
note or audit. Chart publication is a separate step after the Console tag.
Functional upgrade instructions remain in the note when verified and relevant.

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

 Read `CHANGELOGS/<stable>.md` when it exists. Quote its editorial prose in a
 `Corrections éditoriales préservées` preview and keep it verbatim at its
 existing location; it must not appear as a removed diff line. Present the
source and audit diffs, the Mattermost copy-paste preview and the proposed
GitHub Release description. Ask confirmation of exceptional inclusions,
 documentation correction decisions and all proposed content before writing.
 This is a hard gate: urgency or a request to skip questions never authorizes
 writes or external changes without that
 confirmation. Until confirmed, provide previews only.

After explicit validation, add `CHANGELOGS/<stable>.md` and
`CHANGELOGS/<stable>.anomalies.md` to the Release Please MR so both become part
of the tag. Record the candidate tree fingerprint and the audit checksum in
the note. Use `draft`
for an RC and `published` for the stable note. If any evidence changes before
the merge, recompute it and request approval again; do not reuse an old preview.

After the tag, verify the description and copy-paste artifact produced by the
release workflow from the tagged note, and the link to that exact Release in
the milestone description. For a local preview, run
`bash ci/scripts/release-notes.sh render <tag>` to print the public body from
the exact tag. Never edit the tagged material,
publish the Release or send the Mattermost message; the public renderings omit
frontmatter and audit, and the workflow changes only the GitHub description.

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
