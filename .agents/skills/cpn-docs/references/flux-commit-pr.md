# documentation-interne-socle : flux commit et PR

Extrait verbatim de SKILL.md. Charger pour committer, ouvrir une PR ou atterrir dans documentation-interne-socle.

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
