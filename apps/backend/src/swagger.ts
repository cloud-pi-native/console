import type { INestApplication } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import { swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'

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

export function setupSwagger(app: INestApplication) {
  const documentFactory = () => SwaggerModule.createDocument(app, buildSwaggerConfig())
  SwaggerModule.setup(swaggerUiPath, app, documentFactory, {
    swaggerOptions: { persistAuthorization: true },
  })
}
