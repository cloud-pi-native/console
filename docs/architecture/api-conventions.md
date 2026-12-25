# Conventions de l'API

Décision de l'équipe console, cadrée par #3266 dans le lot RefApp #3227. Audit de référence : 2026-12-22 sur `main` `514d8f7`, 79 routes de contrôleurs et autant d'opérations de contrat après le retrait des contrats v1 (#3265). La table complète des routes est publiée dans le sujet #3264.

## Ressources et chemins

- Les collections sont des pluriels en kebab-case : `/projects`, `/service-chains`, `/admin/tokens`.
- Un identifiant de ressource occupe un segment de chemin en UUID, après le nom de la collection : `/projects/:projectId/repositories/:repositoryId`. Jamais de nom après l'identifiant : `clusters/usage/:clusterId` devient `/clusters/:clusterId/usage` (#3268).
- Pas de verbe dans un chemin. L'action métier sans ressource naturelle est une sous-ressource d'action portée par la ressource, en `POST` : `/repositories/:repositoryId/sync`, `/service-chains/:serviceChainId/retry`.
- Dérogations conservées : `users/matching` (recherche), `admin/roles/member-counts` (agrégat), `projects-bulk` (action de masse sur une collection), `healthz`, `version`.
- Profondeur maximale de 4 segments après la racine versionnée ; l'imbrication sous `/projects/:projectId` du schéma v2 fait foi.

## Méthodes et codes de retour

| Méthode | Usage | Code de retour |
| --- | --- | --- |
| `GET` | lecture | 200 |
| `POST` | création d'une ressource | 201 |
| `POST` | action métier | 202 si asynchrone, 200 avec corps sinon |
| `PUT` | remplacement complet | 200 avec le corps de la ressource |
| `PATCH` | modification partielle | 200 |
| `DELETE` | suppression | 204 |

Chaque route déclare ses codes de réponse dans le contrat ts-rest et le contrôleur porte le `@HttpCode` correspondant. Écarts à corriger dans #3268 : les six `POST` d'action en 204 (`services`, `hooks`, `system/plugins`, `sync`, `retry`, `validate`), le `PUT /projects/:projectId/hooks` en 204, le `DELETE /projects/:projectId/members/:userId` en 200 et le `POST /system/settings` en 201 sans ressource créée.

## Enveloppe d'erreur

Tout statut 4xx et 5xx renvoie `{ statusCode, message, error }`, sans pile d'exécution en production. La validation Zod répond en 400 avec la même enveloppe. Le contrat `ErrorSchema` reflète exactement ce corps — sujet #3267.

## Versionnement

`/api/v1` à plat est le schéma historique, `/api/v2` imbriqué sous les projets est le schéma cible : toute ressource nouvelle ou déplacée suit le schéma v2 et aucune route nouvelle n'entre en v1. Le retrait d'une version existante passe par une version majeure de la console.

## Listes

Pas de pagination aujourd'hui. L'obligation naît d'un besoin mesuré de RefApp ou d'un volume constaté et se tranche depuis l'analyse d'écart de #3225 ; aucune route ne pagine seule d'ici là.

## Authentification

Le client console s'authentifie par session OIDC Keycloak ; les intégrations machine à machine par le jeton d'API porté par l'en-tête `x-dso-token`. L'OpenAPI documente les deux schémas et l'authentification depuis le bouton Authorize — sujet #3263.
