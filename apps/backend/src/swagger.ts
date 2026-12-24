import type { INestApplication } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import { ErrorSchema, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { HttpStatus } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { createProblem, problemMediaType, toProblem } from './modules/infrastructure/errors/problem.utils'
import { ValidationException } from './modules/infrastructure/errors/validation.exception'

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
