# ADR et identité documentation-interne-socle

Extrait verbatim de SKILL.md. Charger pour tout ADR ou contenu socle touchant l'identité API.

## Rédaction d'ADR (documentation-interne-socle)

Un ADR ici est un document de preuve : chaque affirmation de
Decision/Context doit être re-dérivable depuis un arbre checkouté, jamais
de mémoire.

Avant d'écrire :

1. Lire `template.md` ET l'ADR le plus récent — les conventions de section
   dérivent (mermaid dans Context, sous-sections `###`, statut `Proposé`
   en français à la rédaction).
2. Balayer le répertoire ADR (ls + grep) pour une couverture antérieure ;
   ouvrir en référençant les ADR qu'il étend. Quand la nouvelle décision
   vit dans le cadre d'un ADR existant, l'écrire comme une ÉVOLUTION de ce
   cadre : réutiliser son vocabulaire, sa structure de sections et ses
   formats de tables, étendre ses matrices en place, et rétrograder les
   motifs externes (ex. rôles prédéfinis GitLab) en motivation dans
   Context — un ADR important un modèle externe comme son propre cadre se
   lit comme un vocabulaire concurrent et se fait réécrire. Le titre
   reflète la famille (les successeurs de droit-fins prennent
   `Droits fins - <sujet>`, ADR 019 précédent).
3. Balayer le dépôt précédent au-delà de main d'abord : les migrations
   vivent sur des branches/PR fusionnées avant d'atteindre le package.json
   de la branche par défaut — `git log --all --grep`, PR ouvertes/fusionnées,
   et `git grep -h "from '<pkg>' <remote/main> -- apps | sort | uniq -c |
   sort -rn` pour les comptes d'usage réels. Inventorier la stack du dépôt
   cible depuis ses manifests et quantifier la friction avec des comptes
   concrets — « certains stores » ne survit pas à la revue.
4. Distinguer politique et dépendance : une entrée overrides/constraints
   dans `pnpm-workspace.yaml` prouve qu'AUCUNE adoption directe n'existe —
   lire l'en-tête de section avant de citer.
5. Sonder les affirmations d'API de librairie sur l'artefact publié, pas la
   mémoire des docs : `npm pack <pkg>@<ver>` + sonde require `node -e` sur
   le tarball ; `npm search <org-prefix>` pour la famille complète de
   paquets avant de cadrer une intégration comme code custom (les bindings
   officiels sortent en lockstep). Enregistrer les versions sondées dans
   Supporting information. Marquer explicitement les surfaces d'API non
   vérifiées quand le code de référence épine un major différent.

Rédaction : français, conclusion d'abord, pas de règles `---`.
`Supporting information` est l'inventaire de preuve : comptes, pins de
version, références de PR, numéros d'ADR liés. Les blocs fence Mermaid
conviennent (y compris `sequenceDiagram` — préférer un exemple travaillé
diagrammé là plutôt qu'une reformulation en prose). Budget de prose : tout
ce qui précède `## Supporting information` autour de 5000 caractères
(diagrammes et fences de code exclus) — une direction, pas une règle dure ;
rapporter la figure mesurée et la médiane des voisines. Méthode de
découpe : décider le périmètre par SECTION avant de toucher une phrase ;
chaque fait a UNE maison (Context = problème motivateur, Decision = règle,
Contraintes = coût accepté, Supporting information = inventaire brut) ;
geler la allow-list de préservation AVANT le premier candidat et ne jamais
l'élargir après avoir vu un résultat ; vérifier chaque découpe avec la même
mesure canonique plus un contrôle de survie des références (chaque `#N` et
renvoi d'ADR survit). Les exemples de code et snippets vérifiés sont
porteurs : ne rétrograder que l'inventaire en prose, laisser fences et
lignes de table identiques octet pour octet.

## documentation-interne-socle : identité et visibilité API

Sonder quel canal fonctionne pour l'identité active avant de promettre des
opérations gh : certains tokens reçoivent `Repository not found` sur chaque
appel GraphQL/REST tandis que `git ls-remote` et git push réussissent —
pousser via git/SSH, puis exécuter les appels `gh pr` depuis une identité
qui voit le dépôt. Son endpoint rulesets peut 403 pour les appelants non
admin : la protection de branche est alors invérifiable — dériver les vrais
garde-fous de ce qu'une tentative de fusion refuse, ne pas retenter des
flags.

Matrice de canaux observée (2026-10, PR #126 fusionnée avec zéro revue) :

- La visibilité du dépôt diffère selon l'identité : sonder avant de
  router un appel — `gh api user` pour le login actif, puis `GET
  repos/<r>` ; une identité sans appartenance voit le dépôt invisible
  (REST + GraphQL 404). Router les appels gh de ce dépôt à travers
  l'identité qui voit le dépôt et détient les droits d'écriture.
- Une identité avec `permissions.maintain=true` peut
  `gh pr create`/`view`/`ready` ; sur `Could not resolve to a
  Repository`, replier sur REST (ouvrir `gh api repos/.../pulls --method
  POST`, fusion `PUT /pulls/<N>/merge --method PUT -f
  merge_method=squash -f sha=<head>`).
- L'`origin` d'un clone jj peut être HTTPS sans identifiants :
  `git remote set-url origin git@github.com:...` une fois.
- Jamais `export GH_TOKEN=<dump keychain>` dans une session persistante —
  un mauvais token là fait 401 chaque appel gh ultérieur ; un `gh` nu
  (keyring) distingue pollution et perte d'auth réelle.
- Ne jamais conclure « dépôt manquant » d'un 404/403 gh sur ce dépôt privé
  — la vérité terrain est `git ls-remote origin` (fonctionne seulement
  depuis l'outil terminal ; les sous-processus kernel n'ont pas
  `SSH_AUTH_SOCK` — en Python utiliser `gh api repos/<repo>/branches/<name>`
  comme oracle d'état distant).
- Après tout `gh auth switch`, prouver le basculement par `gh api user` —
  un switch silencieusement échoué sort quand même en 0.
