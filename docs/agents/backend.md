# Backend

Read when changing NestJS services, API contracts or auth, or comparing legacy behavior.

## NestJS target

`apps/backend` is the only backend target. The legacy server is removed; use Git history for behavior comparisons, not as an authoring template to extend.

Services receive configuration through injection:
`@Inject(xxxConfigFactory.KEY)` with `ConfigType<typeof xxxConfigFactory>`;
never read `process.env` in services.

API contracts live in `@cpn-console/shared` and are shared with the client via @ts-rest.
Permissions use BigInt bitmasks (`ProjectAuthorized`, `AdminAuthorized`).

## API errors

`ProblemFilter` answers every error with `application/problem+json` (RFC 9457, `ErrorSchema`).
Throw a NestJS HTTP exception with a message for the user; its status gives the `type`.

- 400 for an invalid request, 403 for a missing permission, 404 for an unknown resource.
- 409 when the state refuses the request: name taken, resource in use, project locked or archived.
- 502 (`BadGatewayException`, or an error extending `ExternalServiceError`) when an external service fails.

Database errors are mapped in `problem.utils.ts`. Any other error is a 500 whose message is only logged.

## Integration events

Integrations live in `apps/backend/src/modules/integrations/`. The legacy hook engine and plugin loader are removed.

For NestJS event requirements and integration configuration, read [Integration events and configuration](plugins.md).
