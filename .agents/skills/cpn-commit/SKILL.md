---
name: cpn-commit
description:
  "Use when committing in this repo: conventional commit shape enforced by
  commitlint."
license: Apache-2.0
metadata:
  version: 1.2.0
---

# Commits console

Le hook Husky `commit-msg` exécute commitlint (`commitlint.config.cjs`, qui
étend `@commitlint/config-conventional` avec
`'body-leading-blank': [2, 'always']`). Release Please dérive les bumps de
version du type.

## Prérequis

- Branche de feature issue de `origin/main`, à confirmer par
  `git branch --show-current` — jamais de commit sur `main`.
- Hooks Husky actifs via `pnpm install` ; commitlint rejette un message
  malformé au `commit-msg`.

Un prérequis manquant est un blocage signalé, jamais un changement de
périmètre silencieux.

## Forme du commit

| Règle    | Valeur                                                                                  |
| -------- | --------------------------------------------------------------------------------------- |
| Types    | `feat`, `fix`, `chore`, `docs`, `refactor`, `revert`, `build`, `feature`                |
| Scope    | optionnel, `type(scope):`                                                               |
| Breaking | `type!:` / `type(scope)!:`                                                              |
| Sujet    | impératif, initiale en minuscule, pas de point final                                    |
| Corps    | optionnel, séparé du sujet par exactement une ligne vide                                |
| Footer   | `Refs #N` ; jamais `Closes #N` — les issues se ferment délibérément après vérification  |

Sécurité des références : un `#N` nu se résout vers une issue/PR console.
Les références croisées entre dépôts utilisent une URL complète ou
`owner/repo#N`.

Garder le sujet ≤ 72 caractères — GitHub tronque `messageHeadline` à 72
octets avec `…`, ce qui casse les contrôles de parité de titres en aval.

## Messages à la fusion

Console atterrit via la merge queue en REBASE (`cpn-merge`) — les commits
arrivent tels quels ; aucun message à composer au moment de la fusion. La
qualité du sujet est une affaire de commit (commitlint l'impose). `-m` sur
`gh pr merge` est le booléen de la stratégie `--merge`, jamais un flag de
message.

## Procédure

Message d'une seule ligne :

```bash
git commit -m "fix: prevent null group lookup in keycloak sync"
```

Avec un corps, utiliser un heredoc ; les flags `-m` répétés sont fragiles
sous le quoting shell. La ligne vide après le sujet satisfait
`body-leading-blank` :

```bash
git commit -m "$(cat <<'EOF'
feat(plugins): add vault secret rotation

Supports monthly rotation via the hook post step.

Refs #123
EOF
)"
```

Replier le travail dans le dernier commit avec `git commit --amend`.

## Pitfalls

- Contourner les hooks avec `--no-verify`.
- Amend sur un commit déjà poussé et sous revue.

## Vérification

`git log -1 --format=%B` — la forme correspond au tableau ; le footer
`Refs #N` présent quand une issue se tient derrière le commit.
