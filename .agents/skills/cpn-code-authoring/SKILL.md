---
name: cpn-code-authoring
description:
  "Use when writing or reviewing domain code in cloud-pi-native/console:
  naming consensus, client-service verb vocabulary, layer discipline,
  fixture shape, and migration parity rules for apps/backend and
  nginx routing (references/migration-parity.md)."
license: Apache-2.0
metadata:
  version: 1.2.0
---

# Rédaction de code console

Conventions ratifiées à travers la flotte de PR strangler-fig. Chaque règle
ci-dessous a été décidée en revue, avec une raison de production ; quand le
code et ce skill divergent, corriger le code ou citer l'exception ici.

## Frontière

Ce skill couvre uniquement l'écriture et la revue de code métier. Commits :
`cpn-commit`. PR et corps : `cpn-pr`. Findings de revue et réconciliation
de threads : `cpn-review`. La structure du dépôt et les chaînes
d'environnement restent dans `AGENTS.md`.

## Structure du code

Agencement de `apps/backend/src/` :

- `main.ts`, `main.module.ts` — bootstrap et module racine.
- `config/` — un `*.config.ts` par système externe (argocd, gitlab, harbor,
  keycloak, nexus, sonarqube, service-chain, base), chacun une factory
  `registerAs` injectée en `@Inject(xxxConfigFactory.KEY)` ;
  `*.config.spec.ts` colocalisés.
- `modules/<domain>/` — un répertoire par domaine, autonome. Le jeu de
  fichiers du domaine : `<domain>.module.ts`, `<domain>.controller.ts` +
  `.spec.ts`, `<domain>.service.ts` + `.spec.ts`,
  `<domain>-queries.utils.ts` (selects Prisma + where-builders ; les types
  de records découlent de ses selects), `<domain>.utils.ts` (mappers
  `to<Thing>`, guards), `<domain>.constants.ts` (dont `PLUGIN_NAME`), et
  `<domain>-testing.utils.ts` (factories `makeXxx`). Chaque domaine n'a pas
  chaque fichier — ajouter le fichier quand le souci apparaît pour la
  première fois, jamais avant.
- `modules/infrastructure/` — soucis transverses, même motif de fichiers par
  souci : `auth/` (JWT, token DSO, décorateurs), `database/` (Prisma),
  `events/` (event bus + ponts `@OnEvent`), `logger/`, `permission/`
  (masques BigInt), `pipe/` (ZodValidationPipe), `telemetry/`.
- `utils/`, `prisma/`, `__mocks__/` — helpers à l'échelle du dépôt, client
  généré, doubles de test.

Un nouveau domaine est un nouveau répertoire `modules/<domain>/` suivant ce
jeu de fichiers ; il ne fouille jamais dans les entrailles d'un autre
domaine — les appels inter-domaines passent par le service exporté du
controller de la cible.

## Discipline de couches

- Les services rendent des records Prisma bruts ; les types de records
  viennent des selects de `<module>-queries.utils.ts`. Aucun DTO
  intermédiaire dans les services. Les services ne font que de
  l'orchestration (parser, déléguer aux fonctions de requête, replier les
  résultats, mapper les erreurs) ; l'accès DB vit dans les queries utils,
  enveloppé dans `$transaction` quand plusieurs requêtes doivent être
  atomiques.
- Les controllers mappent les records vers les formes du contrat via des
  mappers `to<Thing>` dans `<module>.utils.ts`. Les controllers ne portent
  aucune logique métier.
- Les where-builders se nomment `generate<Domain><PrismaType>`
  (`generateZoneWhere`, `generateUserWhere`).
- `*-queries.utils.ts` exporte des fonctions simples, jamais une classe ni
  de la DI : premier paramètre `tx: Prisma.TransactionClient` (un
  `PrismaService` le satisfait) ; verbes `list*` pour `findMany`,
  `upsert*`/`get*` sinon ; where-builders privés nommés `<model>Where`. Les
  services passent leur Prisma injecté ou un client `$transaction`. Les
  types de records basés sur les selects se nomment `<Domain>Record`
  (`UserRecord`, `StageRecord`) et vivent dans le même fichier, dérivés des
  selects (`Prisma.XGetPayload<{ select: ... }>`).
- Les défauts appartiennent au `.default()` zod du contrat, jamais en
  argument de service optionnel.
- La configuration arrive par injection
  (`@Inject(xxxConfigFactory.KEY)` + `ConfigType<...>`), jamais
  `process.env`.

## Vocabulaire client-service

Les services clients de systèmes externes (`gitlab-`, `keycloak-`,
`nexus-`, `registry-`, `sonarqube-`, `vault-`) exposent trois verbes,
décidés dans #2832 :

- `get*` — lecture. Pas d'effet de bord, pas de convergence.
- `create*` — écriture non idempotente. Échoue en collision ; l'appel API
  brut.
- `ensure*` — état voulu en entrée, état convergé en sortie. Doit passer
  par l'util `ensure({ create, reload, onCollision })` du module dans
  `<module>.utils.ts` (spécifique au module, jamais partagé) ; une collision
  relit et rend l'entité existante. Ne supprime jamais.
- `reconcile*` — correction de dérive level-triggered sur une collection,
  appelé pour l'effet (aucune valeur de retour consommée) ; peut créer,
  mettre à jour et supprimer. Vit seulement dans `xxx.service.ts` ; cron
  vault `reconcileZones`/`reconcileProjects`.

## Placement

- Les primitives `ensure*` — ressource externe unique, routées par l'util,
  entité convergée en sortie — vivent dans `xxx-client.service.ts`.
- Les `ensure*` de couche service sont une composition privée par-dessus
  ces primitives (`ensureMavenRepos(project)`) : ils ne ré-implémentent
  jamais la récupération de course.
- `reconcile*` vit seulement dans `xxx.service.ts` — les sweeps ont besoin
  de lectures DB et du droit de suppression, qui sont des soucis
  d'orchestration.

Les verbes d'API externe se reflètent verbatim (`Upsert*Request`, vault
`read`/`write`, nexus `update*`) : le client est l'ombre de l'API, pas son
traducteur. La couche DB garde le vocabulaire Prisma (`prisma.upsert`,
`upsert*` dans les queries-utils).

Un `ensure*` qui doit réutiliser un effet de bord rare (secret, token)
vérifie d'abord au lieu de créer et d'attraper la collision — le
create-first de l'util le ferait tourner à chaque sync
(`ensureAuthApproleRoleSecretId`).

## Consensus de nommage

- `make<Domain>` pour les factories simples ; `make<Domain>Record` seulement
  là où le module exporte un type `<Domain>Record`. Les formes enrichies
  prennent un suffixe `With<Property>` (`AdminTokenRecordWithHash`,
  `makeZoneWithDetails`).
- Les overrides de factory sont `Partial<Thing>` ; une intersection
  `Omit` par-dessus `Partial` est redondante. Les builders d'objets imbriqués
  (`makeAdminTokenOwner`) ne sont extraits que si aucune factory existante
  ne produit la forme exacte du select — sinon réutiliser le make partagé
  (`makeUser()`).
- Pas d'imports aliasés (`createStage as createStageQuery`) ; les méthodes
  de classe ne masquent pas les imports de scope module, l'alias n'est donc
  jamais nécessaire.
- Les factories exigent des annotations de retour explicites : l'étalement
  des overrides élargit silencieusement le type inféré.

## Fixtures et tests

- Les factories `makeXxx` vivent uniquement dans le cycle de vie de test
  (`*-testing.utils.ts`), jamais importées par le code de prod.
- Les fixtures doivent épouser la forme exacte du payload sélectionné :
  `adminTokenSelect` exclut `hash`, d'où `makeListedToken` et
  `ListedAdminToken = Omit<AdminTokenRecord, 'hash'>`.
- Un tirage faker ne doit jamais pouvoir franchir un seuil de branche
  (épingler la fenêtre du tirage), sinon la CI flappe.
- Les doubles sont `mockDeep` (sûreté de type plutôt que `vi.fn()` ou
  mocks faits main) ; pas d'appel au scope describe.
- Les erreurs d'événement de plugin en échec sont levées par le service
  appelant (UnprocessableEntity/InternalServerError), pas par
  AppEventsService ; mocker
  `appEvents.emitClusterEvent.mockResolvedValue({ keycloak: { status: 'KO',
  message: 'ko' } })`.

## Parité de migration

Les règles pour comparer `apps/backend` avec le `apps/server` supprimé dans
l'historique Git vivent dans
[references/migration-parity.md](references/migration-parity.md).

## Réaligner une branche ouverte

Reconnaître le terrain avant de renommer : grepper les noms exportés à
travers toutes les branches ouvertes, agréger, adopter le motif majoritaire,
renommer les marginaux. Le périmètre est ce que la PR a introduit (diff vs
main), pas ce qu'elle a hérité de main.

## Vérification

Vérifier avec les specs ciblées du module
(`cd apps/backend && pnpm vitest run src/modules/<module>`) ;
le Playwright E2E exige Docker et se juge en CI, pas en local.

## Pitfalls

- `user-queries.utils.ts` garde `buildAllUsersWhere`/`buildMatchingUsersWhere`
  et `getUsers`/`getMatchingUsers` (findMany) : elles précèdent la convention
  et sont renommées quand le module user est touché, pas avant.
- `auth-testing.utils.ts` `makeAdminToken` garde des overrides custom : sa
  forme de owner `{ id, adminRoleIds, type }` n'est pas
  `AdminTokenRecord['owner']`.
- `ZodValidationPipe` se replie en message de chaîne nue quand toutes les
  issues en partagent une, épousant les corps 400 legacy de
  `parseZodError`.

## Voir aussi

`cpn-create-skill` (le format de ce skill) · `cpn-commit` · `cpn-pr` ·
`cpn-review` (l'application de ces règles en revue).
