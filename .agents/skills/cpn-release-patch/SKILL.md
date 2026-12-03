---
name: cpn-release-patch
description:
  "Use when cutting a patch hotfix in this repo: the milestone's merged PRs
  are the backport set, duplicated onto the base tag with plain git."
license: Apache-2.0
metadata:
  version: 1.1.0
---

# Backport hotfix console

Couper `hotfix/<x.y.z>` depuis le tag de patch précédent pour que
release-please ouvre la PR de patch release. Le lot de backport est les
**propres PR fusionnées du milestone cible**, jamais un diff
`BASE_TAG..main` — `main` porte les commits de dev de la prochaine mineure
dont les patch-ids sont absents du tag (mesuré sur 9.24.5 : 16 commits
dans le milestone contre 35 depuis le diff).

## Prérequis

- Accès en écriture :
  `gh api repos/cloud-pi-native/console --jq .viewerPermission`.
- Le tag existe : `git rev-parse -q --verify <tag>` ; récupérer tags et
  branches depuis le remote console avant de les lire
  (`git fetch origin --tags --prune`).
- Le prochain milestone de patch existe et est ouvert :
  `gh api 'repos/cloud-pi-native/console/milestones?state=open'`.

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Procédure

1. **Lot de backport.** Récupérer les numéros de PR fusionnées du milestone
   via l'API issues, puis chaque SHA réel via l'endpoint pulls — l'API
   issues rend `pull_request.merge_commit_sha: null` :

```bash
gh api "repos/cloud-pi-native/console/issues?milestone=<num>&state=closed" \
  --jq '.[] | select(.pull_request != null) | .number'
gh api repos/cloud-pi-native/console/pulls/<n> --jq .merge_commit_sha
# retirer les nulls / doublons, garder le résultat dans /tmp/backport-ids.txt
# (un SHA par ligne)
```

2. **Reconstruire la chaîne sur le tag.** Détacher HEAD au tag lui-même,
   puis rejouer le lot en cherry-pick — aucun commit d'échafaudage vide :

```bash
git checkout --detach <tag>
git cherry-pick --empty=keep $(tr '\n' ' ' < /tmp/backport-ids.txt)
TIP=$(git rev-parse HEAD)
```

   Sur un conflit, le résoudre, `git add <file>`,
   `git cherry-pick --continue` ; pour abandonner un commit cassé,
   `git cherry-pick --skip`.

3. **Vérifier avant de pousser.** Nombre de commits exact (taille du
   milestone, pas d'échafaudage), zéro marqueur de conflit dans
   `<tag>..$TIP`, et `git diff --name-only $TIP origin/main` limité aux
   fichiers release-please (`package.json`, `CHANGELOG.md`,
   `.release-please-manifest.json`,
   `.github/release-please-manifest.json`) — tout autre fichier signifie un
   commit manqué ou mal ordonné. Les sujets doivent correspondre aux titres
   de PR du milestone, sans fuite de next-minor.

4. **Pousser la branche que release-please surveille.** `hotfix/*` est le
   seul préfixe autorisé sur `main` sans branche de feature (`cpn-pr`) :

```bash
git push origin HEAD:refs/heads/hotfix/<x.y.z>
```

Ne jamais couper le tag à la main — release-please ouvre
`chore: Release v<x.y.z>` depuis la branche (`always-bump-patch` sur
`hotfix/*`). L'atterrissage de cette PR de release suit `cpn-pr` et
`cpn-merge`.

## Pitfalls

- `git checkout -b <branch> <tag>` laisse la branche ancrée au tag au lieu
  de la chaîne rejouée — détacher au tag, cherry-pick, puis pousser
  `HEAD:refs/heads/<branch>` ; jamais committer sur le checkout du tag
  lui-même.
- Une branche distante `hotfix/*` périmée rejette le push
  (non-fast-forward). Récupérer la branche, puis re-pousser avec un lease :
  `git fetch origin 'refs/heads/hotfix/*:refs/remotes/origin/hotfix/*'`
  puis
  `git push
  --force-with-lease=refs/heads/hotfix/<x.y.z>
    :refs/remotes/origin/hotfix/<x.y.z>
  cloud-pi-native HEAD:refs/heads/hotfix/<x.y.z>`.
- Les clones de ce dépôt peuvent porter un second `origin` ; toujours nommer
  le remote `cloud-pi-native` explicitement pour fetch et push.
- Les conflits de cherry-pick sont attendus quand une PR du milestone a
  touché des fichiers aussi changés entre tags — résoudre en faveur de
  l'intention de la PR du milestone, puis relancer les garde-fous de
  l'étape 3 avant de pousser.

## Vérification

`git ls-remote origin refs/heads/hotfix/<x.y.z>` égale `$TIP`, et la PR
release-please vise `hotfix/<x.y.z>`.

## Voir aussi

`cpn-pr` (conventions
de branche) · `cpn-merge` (atterrissage de la PR de release) ·
`cpn-dev` (cycle de vie).
