---
name: cpn-docs
description: Use when editing cloud-pi-native docs repos or authoring ADRs.
license: Apache-2.0
metadata:
  version: 1.0.0
---

# Contributions aux docs cloud-pi-native

## Les deux dépôts

- `cloud-pi-native/documentation` — site VitePress, prose en français,
  markdown + `docs/.vitepress/sidebar.json` (JSON simple, indent 4).
  Checkout : `~/Source/Repos/github.com/cloud-pi-native/documentation`.
  Toute nouvelle page DOIT être enregistrée dans `sidebar.json` sous sa
  section, sinon elle est inatteignable ; valider avec
  `node -e "JSON.parse(...)"` après édition. Ignorer
  `docs/.vitepress/dist/` (sortie de build, bruit de grep). Contrôle
  exécutable : `pnpm install --frozen-lockfile && pnpm build` — le build
  échoue sur liens/ancres morts, donc il valide les entrées sidebar et les
  renvois inter-pages en quelques secondes. Pas de linter de longueur de
  ligne markdown (eslint seulement).
- `cloud-pi-native/documentation-interne-socle` — markdown français plat,
  PAS de VitePress, PAS de sidebar, PAS de build : un nouveau fichier n'a
  besoin d'aucun enregistrement. Git simple (jj n'est PAS initialisé ici ;
  `jj git fetch` ne propose qu'init), branche par défaut `main`, origin
  `git@github.com:cloud-pi-native/documentation-interne-socle.git`
  (voie SSH — les push arrivent comme l'identité SSH configurée du contributeur). Les ADR vivent dans
  `architectural-decision-record/` en `NNN-slug.md` (numéro zéro-padé ;
  suivant = plus haut existant + 1) à côté de `template.md` (Nygard : Date /
  Status / Context / Decision / Consequences / Supporting information).
  Les autres dossiers racine (troubleshooting-guide, post-mortem,
  observabilite…) suivent le même motif de markdown plat.

## Avant de forker un workspace — localiser la branche de contenu

La copie de travail du clone peut être sur une branche de PR OUVERTE, pas
`main@origin` — les répertoires cibles ne peuvent exister QUE là, et forker
un workspace à `main@origin` rend « no such file » pour des fichiers à
peine lus.

1. `gh pr list -R cloud-pi-native/documentation --state open --json
   number,headRefName` — où vit le contenu cible.
2. `jj log -r 'all()' -n 10` — quel bookmark porte le parent du checkout.
3. Si le répertoire cible est sur une branche de PR ouverte : épingler le
   workspace à ce bookmark (`jj workspace add ../<repo>.<unit> -r
   <pr-branch>`), committer dessus, avancer le bookmark — un tour en
   fast-forward sur la PR existante ; jamais ouvrir une PR dupliquée.

## Rédaction de fiche (guide/rbac, pages service)

- Copier exactement la structure de la fiche SŒUR (titre `# Groupes
  Keycloak et <Outil>`, ligne d'intro, table `## Vue par rôle`, sections
  numérotées, `## Qui gère quoi ?`). La cohérence bat la créativité.
- Les fiches ne portent AUCUN séparateur `---` entre sections. En balayant
  des lignes `---` n'importe où, d'abord se garder des titres setext : un
  `---` juste sous une ligne de texte non vide est un soulignement H2, pas
  un séparateur — le retirer fusionne des paragraphes en silence.
- Le préfixe de sujet de commit est `doc:` (singulier) — l'historique de
  `documentation` et son garde-fou d'atterrissage rejettent `docs:`
  (documentation-interne-socle accepte les deux). Corps de PR en français.
- La source de vérité des mappings de rôles est le CODE console, jamais
  d'autres docs : `apps/backend/src/modules/integrations/<outil>/`
  (checkouts anciens : `apps/server-nestjs`) plus `modules/core/` pour les
  services transverses comme `project-secrets` — PAS les arbres gelés
  `apps/server` ni `plugins/<outil>/`. Les globs sans le segment
  `integrations/` ne rendent rien : un grep vide sur l'arbre console est un
  chemin faux, pas une couverture manquante. La réécriture NestJS a divergé
  (GitLab : devops mappe vers Maintainer, pas Developer ; niveau par défaut
  GUEST, pas DEVELOPER ; plus les flags instance admin/auditor — voir
  `cpn-dev`). Lire le `<outil>.constants.ts` du module pour les défauts de
  chemins de groupes et le service/utils pour le mapping réel.
- Avant d'écrire une NOUVELLE fiche, balayer tout le dépôt (historique git
  `--all` et arbre courant) pour une couverture existante du RBAC de cet
  outil (ex. table de rôles `guide/roles.md`, `platform/iam.md`) ;
  restructurer, ne pas inventer. Une fois la fiche atterrie, la page
  générale doit LIEN vers elle, pas garder sa propre table de mapping —
  direction de consolidation : la fiche porte le mapping + les clés de
  config ; les pages générales gardent un paragraphe de prose + un lien.

## Auditer les fiches contre l'implémentation

Diffuser la table de mapping de chaque fiche contre les constantes du
module ET la fonction de mapping (les constantes donnent les chemins de
groupes ; les utils `generateXxxMapping` donnent les niveaux d'accès
résultants, dont la réduction highest-wins et les niveaux de repli). Une
fiche correcte au moment de sa rédaction peut être fausse un jour plus tard
si écrite contre l'arbre gelé — toujours re-dériver depuis le backend live
avant de pousser du contenu de fiche.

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

## Flux commit + PR (documentation-interne-socle)

- Branche `docs/<slug>` depuis `origin/main` frais (`git fetch origin main
  && git switch -c docs/<slug> origin/main`) ; contrôle d'isolation
  `git status --porcelain` (un ADR = un fichier). Écrire le message de
  commit dans un fichier et utiliser `git commit -F` — les apostrophes
  françaises détonnent le quoting `-m` inline, et un échec d'eval en cours
  de commande saute silencieusement un commit+push chaîné. Sujet de commit :
  l'historique accepte `doc:` ET `docs:` ici — s'aligner sur la série
  voisine qu'on chevauche.
- Les révisions amendent (`git commit --amend`) et poussent avec
  `--force-with-lease` — les PR de docs ne portent pas de CI, rien n'est
  invalidé. Une correction d'un ADR déjà fusionné est une PR fraîche depuis
  `origin/main` à jour (un force-push après merge n'atterrit jamais).
  Éditer un ADR dont le checkout a bougé vers du travail sans rapport :
  épingler une `git worktree add <scratch>/<slug> <branch>` jetable et
  éditer là.
- PR : base `main`, `--draft`, corps français dans la forme canonique
  (`## Issues liées` / `Quel est le comportement actuel ?` / `Quel est le
  nouveau comportement ?` / `Cette PR introduit-elle un breaking change ?`
  / `Autres informations`). Pas de template de PR de dépôt (`.github/`
  absent) ; les PR voisines ne portent pas de labels.
- Auteur de PR : les PR sont authored par le compte propre du
  contributeur ; `gh pr create` tourne comme le compte ACTIF de gh —
  vérifier `gh api user` avant de créer, ne jamais épingler le token
  d'un autre compte dans la commande. Une demande de revue d'ÉQUIPE à un token write-not-admin est
  acceptée-puis-ignorée (la relecture liste `teams` vide) : garder la
  demande de revue ciblée sur la seule équipe `cloud-pi-native/socle` et
  signaler si elle ne peut pas aboutir — ne jamais substituer un compte
  personnel. Une approbation par une autre personne habilitée ne
  nécessite pas de la nommer dans les demandes de revue.
- Post-création : attendre `MERGEABLE`/`CLEAN` ; `mergeStateStatus` lit
  UNKNOWN quelques secondes après création, et peut rester unknown à travers
  des polls après un NOUVEAU commit (recompute asynchrone) — `git ls-remote
  origin refs/heads/<branch>` fait foi ; ne rien re-pousser tant que la ref
  concorde. Brouillon→ready : REST `POST /pulls/<N>/ready` peut 404
  pour un token sans le scope requis — utiliser `gh pr ready <N>
  --repo cloud-pi-native/documentation-interne-socle` (GraphQL) comme
  compte actif, confirmer `draft=false` en relecture.
- Écritures JSON curl brutes (titre, corps, merge) :
  `--data-binary @file.json` + `Content-Type: application/json`, jamais
  `-f`/`-F` (multipart → 400 à chaque tentative). Les payloads construits
  inline (heredoc dans la même commande chaînée) peuvent déclencher le
  garde script-scan de la gateway d'exécution — construire le payload par
  une étape d'écriture de fichier et le passer par
  `--body-file`/`--input`.
- `POST /pulls` rend un HTTP 500/502 à corps vide PAR INTERMITTENCE
  (~70 % d'échec observé : `201 500 422 422 422 422 500 500 500 500`).
  Retenter en boucle bornée ; avant chaque tentative exécuter
  `GET /pulls?state=all&head=<owner>:<branch>` et s'arrêter dès qu'il rend
  un numéro (un 5xx peut quand même avoir créé la PR ; la tentative
  suivante 422 comme doublon). Ne pas bisecter titre/corps/branche contre
  un endpoint intermittent — répéter le contrôle ~10x avant de croire une
  comparaison à résultat unique, jamais changer deux variables entre
  tentatives. Une PR de sonde ouverte pour tester l'endpoint est une vraie
  PR : la fermer dans la même commande, titrée
  `probe: endpoint test (closed, no content)`.
- Merge (pas de protection de branche, pas de rulesets, pas de CI) : REST
  `PUT /pulls/<N>/merge`, `merge_method: squash`, `sha` épinglé à la tête
  gated, `commit_title` explicite (= titre PR + ` (#N)`) et
  `commit_message` (= le corps du commit de branche vérifié avec
  trailers) ; construire le payload dans un fichier avec asserts, relire
  `merged`, `merge_commit_sha` et `git/ref/heads/main`, et prouver que
  l'arbre atterri égale l'arbre de tête (`git rev-parse <landed>^{tree}` ==
  `git rev-parse <head>^{tree}`).
- Les garde-fous de parité de titre d'atterrissage lisent
  `commits[0].messageHeadline` — une PR multi-commits ne peut jamais
  passer : aplatir d'abord la branche en UN commit (`git reset --soft
  <base>` + `git commit -F`, push `--force-with-lease`), aligner le titre
  de PR sur le sujet, puis relire `mergeable_state` jusqu'à sortie de
  `unknown`. Tête de PR même-dépôt sur REST : `POST /pulls` veut le nom de
  branche NU comme `head` (`owner:branch` échoue 422 `head: invalid`) ;
  `-f draft=true` est honoré sur le même POST.

## Garde-fous d'atterrissage (documentation)

Sonder le garde-fou live avant de promettre un atterrissage — le dépôt a
porté plus d'une configuration. Lire `gh pr view <M> --json
mergeable,mergeStateStatus` et l'endpoint rulesets avec le token qui
fusionnera ; croire cette lecture plutôt que toute règle mémorisée.

Configurations observées, plus récentes d'abord :

- Pas de ruleset d'approbation, pas de CI : une fusion squash sans revues a
  atterri proprement. C'est la mesure la plus récente — la traiter comme
  courante sauf désaccord de la sonde live.
- Plus tôt : un ruleset exigeant « 1 approving review by reviewers with
  write access ». `gh pr merge --squash --admin` a ÉCHOUÉ avec une erreur
  GraphQL alors que `mergeable` disait MERGEABLE : `--admin` contourne la
  protection de branche, pas une règle de revue requise, et l'auteur ne
  peut s'auto-approuver. `BLOCKED` sans revue `APPROVED` signifie qu'un
  approbateur EXTERNE est nécessaire — le signaler, ne pas retenter avec
  plus de flags.
- Note de garde-fou : le préfixe de sujet de commit `doc:` est accepté par
  le contrôle.

## Pitfalls de push jj (documentation)

- Divergence de clone frais : un clone plain-git de ce dépôt (quand le
  checkout jj est absent) rapporte `HEAD -> main, origin/main` — sans
  danger ; `git push -u origin <branch>` atterrit. Sonder d'abord le chemin
  du checkout jj ; cloner s'il manque.
- `jj bookmark set <branch> -r @` échoue quand `@` est un enfant vide non
  décrit du vrai commit — poser le bookmark sur le commit DÉCRIT
  (`--allow-backwards`).
- Un mouvement de bookmark LATÉRAL/ARRIÈRE sur un commit qui ne descend pas
  de la pointe de branche retire silencieusement des commits intermédiaires
  de la PR (le push dit `[move sideways from X to Y]`, la liste de fichiers
  de la PR rétrécit, aucune erreur). Après tout mouvement de bookmark,
  diffuser la liste de fichiers de la PR (`gh pr view --json files`) contre
  l'union des `jj diff -r <rev> --stat` des commits voulus ; un fichier
  manquant = un commit orphelin — `jj rebase -r <orphan> -d <parent>` le
  restaure.
- Un commit en conflit parce qu'il réécrit entièrement un fichier que la
  destination a aussi touché (deux générations du même fichier authored) :
  l'abandonner et le recréer frais sur le bon parent avec le contenu final
  (`jj abandon <rev>; jj new <parent> -m ...; cp <final> <path>`) —
  résoudre soi-contre-soi par marqueurs/split est du churn irrécupérable.
- Vérifier le push avec
  `git ls-remote git@github.com:cloud-pi-native/documentation.git
  refs/heads/<branch>` et
  `gh pr view <n> --json headRefOid` égale à l'id de commit local. Juste
  après un force-move de bookmark, préférer l'API compare
  (`gh api repos/.../compare/<base>...<head> --jq '.files[].filename'`) à
  `gh pr diff --name-only`, qui peut servir une liste de fichiers périmée.

## Découverte de commit source

L'index de recherche de commits GitHub prend environ un jour de retard :
`search/commits` peut rendre 0 pour une fenêtre avec de vrais commits
récents. Avant de rapporter « aucun commit », contre-vérifier `orgs/<org>/
repos` `pushed_at` et énumérer `repos/<repo>/commits?since=` pour chaque
dépôt poussé depuis le jour curseur ; utiliser cette énumération live pour
la fenêtre de sync.
