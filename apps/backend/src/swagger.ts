import type { INestApplication } from '@nestjs/common'
import { ErrorSchema, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common'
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
    .build()

  SwaggerModule.setup(swaggerUiPath, app, () => SwaggerModule.createDocument(app, config), {
    swaggerOptions: { persistAuthorization: true, showExtensions: true },
  })
}
