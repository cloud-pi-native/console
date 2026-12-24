import type { INestApplication } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import type { BaseConfig } from './config/base.config'
import { ADMIN_PERMS, ErrorSchema, PROJECT_PERMS, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { HttpStatus } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { createProblem, problemMediaType, toProblem } from './modules/infrastructure/errors/problem.utils'
import { ValidationException } from './modules/infrastructure/errors/validation.exception'

function listPermissions(permissions: Record<string, bigint>) {
  return Object.entries(permissions).map(([name, value]) => `  - \`${name}\`: ${value}`).join('\n')
}

const description = `REST API of the Cloud π Native console, to manage projects and their repositories, environments, deployments and members.

**Authentication.** Unless stated otherwise, a route requires one of these credentials:
- a DSO token, personal or service, in the \`${tokenHeaderName}\` header;
- a Keycloak access token, in the \`Authorization\` header.

The extensions of each route list the permissions and the project state it requires.

**Formats.** Dates are in ISO 8601. CPU is in cores, GPU in units and memory in GiB.

**Permissions.** A set of permissions is the sum of their values, sent as a decimal string.
- Project:
${listPermissions(PROJECT_PERMS)}
- Administration:
${listPermissions(ADMIN_PERMS)}

**Errors.** Unless stated otherwise, the body of an error is a problem (RFC 9457), sent as \`${problemMediaType}\`. Its \`type\` is stable and identifies the kind of error, and its \`detail\` explains the cause to a reader. A validation error lists each invalid value in \`errors\`.`

export function setupSwagger(app: INestApplication, { appVersion, contactEmail }: Pick<BaseConfig, 'appVersion' | 'contactEmail'>) {
  const config = new DocumentBuilder()
    .setTitle('Console Cloud π Native')
    .setDescription(description)
    .setVersion(appVersion)
    .setContact('Cloud π Native', 'https://cloud-pi-native.fr', contactEmail)
    .setLicense('Apache 2.0', 'https://www.apache.org/licenses/LICENSE-2.0')
    .setExternalDoc('Cloud π Native documentation', 'https://cloud-pi-native.fr/guide/get-started')
    .addApiKey({
      type: 'apiKey',
      name: tokenHeaderName,
      description: `DSO token, personal or service, sent in the ${tokenHeaderName} header.`,
    }, 'dsoToken')
    .addBearerAuth({
      type: 'http',
      description: 'Access token of the console Keycloak realm, sent in the Authorization header.',
    }, 'keycloakJwt')
    .addGlobalResponse(
      {
        status: 400,
        description: 'Bad Request: malformed data or broken business rule.',
        standardSchema: ErrorSchema,
        examples: {
          validation: {
            summary: 'Invalid data',
            value: toProblem(new ValidationException('Le corps de la requête n\'est pas valide', [
              { detail: 'Invalid input: expected string, received undefined', pointer: '#/label' },
            ])),
          },
          rule: {
            summary: 'Broken business rule',
            value: createProblem(HttpStatus.BAD_REQUEST, 'Date d\'expiration trop courte'),
          },
        },
      },
      {
        status: 401,
        description: 'Unauthorized: missing, invalid or expired credentials.',
        standardSchema: ErrorSchema,
        example: createProblem(HttpStatus.UNAUTHORIZED, 'Not authenticated'),
      },
      {
        status: 403,
        description: 'Forbidden: insufficient permissions.',
        standardSchema: ErrorSchema,
        example: createProblem(HttpStatus.FORBIDDEN, 'Permissions insuffisantes pour ce projet'),
      },
      {
        status: 404,
        description: 'Not Found: the resource does not exist.',
        standardSchema: ErrorSchema,
        example: createProblem(HttpStatus.NOT_FOUND, 'Projet introuvable'),
      },
      {
        status: 409,
        description: 'Conflict: name already taken, resource still in use, or project state that does not allow the operation.',
        standardSchema: ErrorSchema,
        example: createProblem(HttpStatus.CONFLICT, 'Le projet est archivé'),
      },
      {
        status: 500,
        description: 'Internal Server Error: unexpected failure.',
        standardSchema: ErrorSchema,
        example: createProblem(HttpStatus.INTERNAL_SERVER_ERROR, 'Une erreur interne est survenue'),
      },
    )
    .addTag('AdminRole', 'Roles granting administration permissions on the console.')
    .addTag('AdminToken', 'Tokens giving services access to the API with administration permissions.')
    .addTag('Auth', 'Sign-in of the console users.')
    .addTag('Cluster', 'Kubernetes clusters the projects deploy to.')
    .addTag('Deployment', 'Deployments of a project.')
    .addTag('Environment', 'Environments of a project.')
    .addTag('Healthz', 'Health of the API itself.')
    .addTag('Log', 'Logs of the operations run by the console.')
    .addTag('Project', 'Projects and their lifecycle.')
    .addTag('ProjectBulk', 'Actions applied to several projects at once.')
    .addTag('ProjectHooks', 'Replay of the operations that provision a project in the external services.')
    .addTag('ProjectMembers', 'Members of a project and their roles.')
    .addTag('ProjectRoles', 'Roles granting permissions on a project.')
    .addTag('ProjectSecrets', 'Secrets of a project in the external services.')
    .addTag('ProjectServices', 'External services of a project and their configuration.')
    .addTag('Repository', 'Git repositories of a project and their synchronization.')
    .addTag('ServiceChain', 'Network service chains, when the OpenCDS integration is enabled.')
    .addTag('ServiceMonitor', 'Health of the external services the console relies on.')
    .addTag('Stage', 'Stages that classify the environments.')
    .addTag('SystemConfig', 'Global configuration of the external services.')
    .addTag('SystemSettings', 'Global settings of the console.')
    .addTag('User', 'Users of the console.')
    .addTag('UserTokens', 'Personal access tokens of the current user.')
    .addTag('Version', 'Version of the console.')
    .addTag('Zone', 'Zones that group the clusters.')
    .build()

  SwaggerModule.setup(swaggerUiPath, app, () => setProblemMediaType(SwaggerModule.createDocument(app, config)), {
    swaggerOptions: { persistAuthorization: true, showExtensions: true },
  })
}

// Nest Swagger documents every response of a route with the same media type
function setProblemMediaType(document: OpenAPIObject): OpenAPIObject {
  const operations = Object.values(document.paths).flatMap(({ get, post, put, patch, delete: remove }) => [get, post, put, patch, remove])
  for (const response of operations.flatMap(operation => Object.values(operation?.responses ?? {}))) {
    if (!response || !('content' in response) || !response.content) continue
    const json = response.content['application/json']
    if (json?.schema && '$ref' in json.schema && json.schema.$ref === '#/components/schemas/Problem') {
      response.content = { [problemMediaType]: json }
    }
  }
  return document
}
