import type { INestApplication } from '@nestjs/common'
import { ErrorSchema, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'

export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Console Cloud π Native')
    .setVersion('1.0')
    .addApiKey({
      type: 'apiKey',
      name: tokenHeaderName,
      description: `Jeton DSO (jeton personnel ou de service), envoyé dans l'en-tête ${tokenHeaderName}.`,
    }, 'dsoToken')
    .addBearerAuth({
      type: 'http',
      description: 'Jeton d\'accès Keycloak du realm de la console, envoyé dans l\'en-tête Authorization.',
    }, 'keycloakJwt')
    .addGlobalResponse(
      { status: 400, description: 'Bad Request', standardSchema: ErrorSchema },
      { status: 401, description: 'Unauthorized', standardSchema: ErrorSchema },
      { status: 403, description: 'Forbidden', standardSchema: ErrorSchema },
      { status: 404, description: 'Not Found', standardSchema: ErrorSchema },
      { status: 500, description: 'Internal Server Error', standardSchema: ErrorSchema },
    )
    .build()

  SwaggerModule.setup(swaggerUiPath, app, () => SwaggerModule.createDocument(app, config), {
    swaggerOptions: { persistAuthorization: true, showExtensions: true },
  })
}
