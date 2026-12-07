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

## Références (chargement à la demande)

- `references/adr-socle.md` — rédaction d'ADR et identité/visibilité API de documentation-interne-socle. Charger pour tout ADR ou contenu socle touchant l'identité API.
- `references/flux-commit-pr.md` — branche, commit, PR, garde-fous d'atterrissage, pitfalls jj, découverte du commit source. Charger pour committer ou ouvrir une PR dans documentation-interne-socle.
