import type { INestApplication } from '@nestjs/common'
import type { BaseConfig } from './config/base.config'
import { ADMIN_PERMS, ErrorSchema, PROJECT_PERMS, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'

function listPermissions(permissions: Record<string, bigint>) {
  return Object.entries(permissions).map(([name, value]) => `\`${name}\` ${value}`).join(', ')
}

const description = `REST API of the Cloud π Native console, to manage projects and their repositories, environments, deployments and members.

**Authentication.** Unless stated otherwise, a route requires one of these credentials:
- a DSO token, personal or service, in the \`${tokenHeaderName}\` header;
- a Keycloak access token, in the \`Authorization\` header.

The extensions of each route list the permissions and the project state it requires.

**Formats.** Dates are in ISO 8601. CPU is in cores, GPU in units and memory in GiB.

**Permissions.** A set of permissions is the sum of their values, sent as a decimal string.
- Project: ${listPermissions(PROJECT_PERMS)}.
- Administration: ${listPermissions(ADMIN_PERMS)}.

**Errors.** Unless stated otherwise, the body of an error holds its \`statusCode\`, a \`message\` and the name of the status in \`error\`. An invalid request returns one message per invalid value.`

export function setupSwagger(app: INestApplication, { appVersion, contactEmail }: Pick<BaseConfig, 'appVersion' | 'contactEmail'>) {
  const config = new DocumentBuilder()
    .setTitle('Console Cloud π Native')
    .setDescription(description)
    .setVersion(appVersion)
    .setContact('Cloud π Native', 'https://cloud-pi-native.fr', contactEmail)
    .setLicense('Apache 2.0', 'https://www.apache.org/licenses/LICENSE-2.0')
    .setExternalDoc('Cloud π Native documentation', 'https://cloud-pi-native.fr/guide/get-started')
    // Relative to the document, so that it targets the instance that serves it
    .addServer('/', 'This console')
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
            value: new BadRequestException(['label: Invalid input: expected string, received undefined']).getResponse(),
          },
          rule: {
            summary: 'Broken business rule',
            value: new BadRequestException('Le projet est archivé').getResponse(),
          },
        },
      },
      {
        status: 401,
        description: 'Unauthorized: missing, invalid or expired credentials.',
        standardSchema: ErrorSchema,
        example: new UnauthorizedException('Not authenticated').getResponse(),
      },
      {
        status: 403,
        description: 'Forbidden: insufficient permissions, or project state that does not allow the operation.',
        standardSchema: ErrorSchema,
        example: new ForbiddenException('Permissions insuffisantes pour ce projet').getResponse(),
      },
      {
        status: 404,
        description: 'Not Found: the resource does not exist.',
        standardSchema: ErrorSchema,
        example: new NotFoundException('Projet introuvable').getResponse(),
      },
      {
        status: 500,
        description: 'Internal Server Error: unexpected failure.',
        standardSchema: ErrorSchema,
        example: { statusCode: 500, message: 'Internal server error' },
      },
    )
    // Nest Swagger names the tag of a route after its controller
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

  SwaggerModule.setup(swaggerUiPath, app, () => SwaggerModule.createDocument(app, config), {
    swaggerOptions: { persistAuthorization: true, showExtensions: true },
  })
}
