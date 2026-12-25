import type { INestApplication } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import { createRequire } from 'node:module'
import { tokenHeaderName } from '@cpn-console/shared'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { schemaComponents } from './schemas'
import { applyAccess, collectRouteAccess } from './swagger-access'

const { version } = createRequire(__filename)('../../package.json') as { version: string }

export function buildSwaggerConfig() {
  return new DocumentBuilder()
    .setTitle('Console Cloud π Native')
    .setDescription('API de la Console Cloud π Native. Chaque route documente ses paramètres, son corps et ses réponses typées depuis les contrats partagés. L\'authentification utilise le jeton d\'API console dans l\'en-tête x-dso-token ou un jeton d\'accès Keycloak au format JWT dans l\'en-tête Authorization.')
    .setVersion(version)
    .addApiKey({ type: 'apiKey', in: 'header', name: tokenHeaderName, description: 'Jeton d\'API console' }, 'dsoToken')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Jeton d\'accès Keycloak' }, 'keycloakJwt')
    .addSecurityRequirements('dsoToken')
    .addSecurityRequirements('keycloakJwt')
    .build()
}

export function createSwaggerDocument(app: INestApplication): OpenAPIObject {
  const document = SwaggerModule.createDocument(app, buildSwaggerConfig())
  applyAccess(document, collectRouteAccess(app))
  return {
    ...document,
    components: {
      ...document.components,
      schemas: {
        ...document.components?.schemas,
        ...schemaComponents,
      } as NonNullable<OpenAPIObject['components']>['schemas'],
    },
  }
}
