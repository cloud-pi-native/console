---
name: cpn-merge
description:
  "Use when merging a reviewed PR in this repo: DoD ledger, threads, CI, and
  human approval gates, then land through the merge queue (rebase)."
license: Apache-2.0
metadata:
  version: 1.3.0
---

# Atterrissage de PR console

Atterrissage seulement — n'ouvre jamais (`cpn-pr`), ne relit ni ne
réconcilie (`cpn-review`) ici.

## Garde-fous (tous obligatoires, dans l'ordre)

**1 — Ledger déchargé.** Chaque `- [ ]` de la Définition du fini de
l'issue liée est coché avec preuve. Une case non cochée bloque la fusion :

```bash
gh issue view <N> --repo cloud-pi-native/console --json body --jq .body
```

**2 — Threads réconciliés.** Chaque thread de revue inline résolu — la
section Reconcile de `cpn-review`. Un thread ouvert bloque.

**3 — CI verte.**

```bash
gh pr checks <M> --repo cloud-pi-native/console
```

**4 — Approbation humaine sur la tête courante.** Un push après
approbation la révoque (`dismiss_stale_reviews_on_push`), et une approbation
liée à une tête plus ancienne ne compte pas ; redemander la revue après
tout push :

```bash
R=cloud-pi-native/console; M=<PR>
HEAD=$(gh pr view "$M" -R "$R" --json headRefOid -q .headRefOid)
gh api "repos/$R/pulls/$M/reviews" --paginate \
  --jq 'map(select(.state == "APPROVED" and .commit_id == "'"$HEAD"'")) | length > 0'
```

Jamais d'auto-fusion. `--admin` contourne la mécanique de branche
seulement — jamais ce garde-fou.

**5 — Conventions.** Sujet conventional commit (`cpn-commit`), corps de PR
en français depuis le template (`cpn-pr`), `Refs #N` présent. Corriger
avant de fusionner.

## Fusion

Le ruleset de `main` impose la merge queue et squash est désactivé sur tout
le dépôt — **rebase est la seule méthode de fusion**, et
`gh pr merge --squash` (y compris `--admin`) est rejeté. **Watch et merge
sont deux étapes séparées** — jamais une commande chaînée ; une fusion qui
part sans surveillance atterrit sur des garde-fous périmés.

Étape 1 — watch, observer seulement :

```bash
gh run watch --exit-status --repo cloud-pi-native/console \
  $(gh run list --repo cloud-pi-native/console --branch <branch> --limit 1 \
    --json databaseId -q '.[0].databaseId')
```

Étape 2 — revérifier les garde-fous sur la tête courante, puis entrer dans
la queue :

```bash
gh pr merge <M> --repo cloud-pi-native/console --auto --rebase
```

La queue valide elle-même la tête enqueued ; l'avertissement « merge method
set by queue » est attendu — elle enregistre une fusion REBASE qui
atterrit quand le lot de la queue est vert. `--admin` ne contourne pas la
queue : c'est la seule voie, pas une voie rapide. Tous les checks verts
mais la fusion refusée (`mergeStateStatus` `BLOCKED`) → enqueuer d'abord le
garde-fou SonarQube (`cpn-pr` · Après l'ouverture). Les PR empilées
atterrissent base d'abord, chacune passant par la queue séparément. Jamais
de force-push sur `main` ; jamais pousser le commit de merge de la queue.
Sur éjection, inspecter la cause. Si la branche de PR doit être rebasée ou
ses conflits résolus, déléguer à `cpn-pr` : rebaser sur la cible à jour
puis, avec approbation, ne publier que la branche de PR avec un
`--force-with-lease` épinglé. Revérifier tous les garde-fous, y compris
l'approbation humaine sur la nouvelle tête, avant de réarmer
`--auto --rebase`.

## Post-fusion

1. `gh pr view <M> --repo cloud-pi-native/console --json state` → `MERGED`.
2. **Acceptation manuelle** — une fusion est une affirmation, pas un
   résultat vérifié : exposer l'état déployé et laisser l'utilisateur
   valider. Jamais fermer l'issue sur la seule fusion.
3. Fermer l'issue délibérément — tasklist N sur N plus acceptation — puis
   `gh issue close <N> -R cloud-pi-native/console -c "Réglée par <PR URL>"`.
4. Rebaser les PR empilées sur le nouveau `main`.
5. Nettoyage : `git worktree remove ../console.<topic>` et
   `git branch -d <branch>` (`cpn-delegate` · Après l'atterrissage).

## Pitfalls

- Lire « never force-push » comme une interdiction des rebases autorisés de
  branche de PR — la ref protégée est `main` ; la procédure de publication
  sûre appartient à `cpn-pr`.

Scénarios de résolution de conflit : [evals/evals.json](evals/evals.json).

- Fusionner après un nouveau push sans ré-approbation — l'approbation se
  lie à un commit de tête.
- `gh pr merge -m "texte"` pour poser un message — `-m` est le booléen
  `--merge` ; les flags de message sont `-t <subject>` / `-b <body>`.
- `--squash` (même avec `--admin`) — la queue le rejette ; rebase only.
- `Closes #N` dans le corps de fusion — l'auto-fermeture part avant que le
  ledger soit vérifié ; les issues se ferment délibérément.
- Watch et merge joints par `&&` — la fusion part sur des garde-fous
  périmés.
- `--admin` pour sauter le garde-fou 4 — interdit.

## Vérification

```bash
gh pr view <M> --repo cloud-pi-native/console --json state,mergeCommit
gh pr list --repo cloud-pi-native/console --state open
```

## Voir aussi

`cpn-pr` (ouverture, merge queue) · `cpn-review` (revue, réconciliation) ·
`cpn-delegate` (isolation, nettoyage).
