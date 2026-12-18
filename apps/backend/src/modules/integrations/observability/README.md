# Observability

[← Index transversal de la cartographie](../../../../../../docs/architecture/plugins.md)

## Périmètre et état de migration

Le module `observability` possède l’intégration Grafana de la console :
dépôts de valeurs Helm et de tableaux de bord dans GitLab, groupes
Keycloak de rôles Grafana (lecture/écriture par environnement) et
génération des manifests d’observabilité par projet. Aucun plugin historique :
le module vit directement dans `apps/backend/src/modules/integrations/observability/`.

Ce module est composite : il ne dialogue avec aucun service HTTP propre
et n’expose donc pas de service `*-health.service.ts`. Sa disponibilité
découle de GitLab et Keycloak, couverts par leurs propres sondes
(`/healthz`).

## Relations observées

### Sorties

| Fournisseur | Finalité métier | Nature | Mécanisme observé | Entrées → sorties |
| ----------- | --------------- | ------ | ----------------- | ----------------- |
| GitLab | Dépôt de valeurs `observability` et référentiels projet | fonctionnelle | `ObservabilityClientService` via `GitlabClientService` | projet → fichiers Helm réconciliés |
| Keycloak | Groupes de rôles Grafana par environnement | fonctionnelle | `ObservabilityService` via `KeycloakClientService` | projet/rôles → groupes Grafana synchronisés |

### Entrées

- Événements projet : `ObservabilityService` écoute `project.upsert`
  et réconcilie dépôts, manifests et groupes Grafana du projet.

## Séquences métier

- **Projet** : `project.upsert` → dépôt de valeurs global, manifests
  projet dans le référentiel `infra-observability`, groupes Grafana.
