import type { INestApplication } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import { getContract, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { Logger } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { applyAccess, collectRouteAccess } from './swagger-access'
import { applyContract, collectContractRoutes } from './swagger-contract'

export const dsoTokenSecuritySchemeName = 'dsoToken'
export const keycloakJwtSecuritySchemeName = 'keycloakJwt'

// The backend accepts either credential (see AuthService): one security
// requirement per scheme, so Swagger UI sends whichever one is filled in.
export function buildSwaggerConfig(): Omit<OpenAPIObject, 'paths'> {
  return new DocumentBuilder()
    .setTitle('Console Cloud π Native')
    .setDescription('Description de l\' API Cloud π Native')
    .setVersion('1.0')
    .addTag('console')
    .addApiKey({
      type: 'apiKey',
      in: 'header',
      name: tokenHeaderName,
      description: `Jeton DSO (jeton personnel ou de service), envoyé dans l'en-tête ${tokenHeaderName}.`,
    }, dsoTokenSecuritySchemeName)
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Jeton d\'accès Keycloak du realm de la console, envoyé dans l\'en-tête Authorization.',
    }, keycloakJwtSecuritySchemeName)
    .addSecurityRequirements(dsoTokenSecuritySchemeName)
    .addSecurityRequirements(keycloakJwtSecuritySchemeName)
    .build()
}

// Summaries, descriptions, schemas and examples come from the ts-rest contracts
// of @cpn-console/shared, access requirements from the controller decorators.
export async function setupSwagger(app: INestApplication) {
  const routes = collectContractRoutes(await getContract())
  const accessByOperationId = collectRouteAccess(app)
  const documentFactory = () => {
    const document = SwaggerModule.createDocument(app, buildSwaggerConfig())
    const undocumented = applyContract(document, routes)
    if (undocumented.length) {
      new Logger('Swagger').warn(`Operations without a ts-rest contract: ${undocumented.join(', ')}`)
    }
    applyAccess(document, accessByOperationId)
    return document
  }
  SwaggerModule.setup(swaggerUiPath, app, documentFactory, {
    swaggerOptions: { persistAuthorization: true },
  })
}
