import type { Type } from '@nestjs/common'
import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import type { OpenAPIObject } from '@nestjs/swagger'
import type { AppRoute, AppRouter } from '@ts-rest/core'
import { ErrorSchema, getContract, swaggerUiPath, tokenHeaderName } from '@cpn-console/shared'
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'
import { HTTP_CODE_METADATA, MODULE_METADATA } from '@nestjs/common/constants'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { isAppRoute } from '@ts-rest/core'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { MainModule } from './main.module'
import { ServiceChainModule } from './modules/core/service-chain/service-chain.module'
import { setupSwagger } from './swagger'

// The conditional modules give up after 5 seconds, which loading the whole
// application can exceed: this test does not need them.
vi.mock('@nestjs/config', async importOriginal => ({
  ...await importOriginal<typeof import('@nestjs/config')>(),
  ConditionalModule: { registerWhen: () => class {} },
}))

const httpMethods = ['get', 'post', 'put', 'patch', 'delete'] as const

function isModule(value: unknown): value is Type {
  return typeof value === 'function'
}

function listControllers(module: Type, seen = new Set<Type>()): Type[] {
  if (seen.has(module)) return []
  seen.add(module)
  const imports: unknown[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) ?? []
  const controllers: Type[] = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) ?? []
  return [...controllers, ...imports.filter(isModule).flatMap(imported => listControllers(imported, seen))]
}

// ServiceChainModule is only imported when its integration is enabled
const controllers = [...new Set([MainModule, ServiceChainModule].flatMap(module => listControllers(module)))]

function listRoutes(router: AppRouter): AppRoute[] {
  return Object.values(router).flatMap(value => isAppRoute(value) ? [value] : listRoutes(value))
}

function listOperations(document: OpenAPIObject) {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    httpMethods.flatMap((method) => {
      const operation = item[method]
      return operation ? [{ key: `${method} ${path}`, operation }] : []
    }))
}

// tsc emits the parameter types Nest Swagger relies on, Vitest does not
function defineParamTypes(controller: Type) {
  for (const name of Object.getOwnPropertyNames(controller.prototype)) {
    const handler: unknown = Object.getOwnPropertyDescriptor(controller.prototype, name)?.value
    if (typeof handler === 'function' && name !== 'constructor') {
      Reflect.defineMetadata('design:paramtypes', Array.from({ length: handler.length }).fill(Object), controller.prototype, name)
    }
  }
}

function toDocumentedSchema(schema: z.ZodType): unknown {
  const { $schema: _, definitions: __, ...documented } = schema['~standard'].jsonSchema.output({ target: 'openapi-3.0' })
  return JSON.parse(JSON.stringify(documented).replaceAll('#/definitions/', '#/components/schemas/'))
}

// A reference carries the description of the schema it points to
const DescribedFieldSchema = z.object({ description: z.string().min(1) }).or(z.object({ $ref: z.string() }))

function listUndescribedFields(value: unknown, path: string): string[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, child]) => {
    const undescribed = key === 'properties'
      ? Object.entries(child).filter(([, field]) => !DescribedFieldSchema.safeParse(field).success).map(([name]) => `${path}.${name}`)
      : []
    return [...undescribed, ...listUndescribedFields(child, `${path}.${key}`)]
  })
}

describe('setupSwagger', () => {
  let app: NestFastifyApplication
  let document: OpenAPIObject
  let routes: Map<string, AppRoute>

  beforeAll(async () => {
    controllers.forEach(defineParamTypes)
    const module = await Test.createTestingModule({ controllers }).useMocker(() => ({})).compile()
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    setupSwagger(app, { appVersion: '1.2.3', contactEmail: 'contact@example.com' })
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    document = (await app.inject(`${swaggerUiPath}-json`)).json()
    routes = new Map(listRoutes(await getContract()).map(route => [
      `${route.method.toLowerCase()} ${route.path.replace(/:(\w+)/g, '{$1}')}`,
      route,
    ]))
  })

  afterAll(() => app.close())

  it('should present the API and the instance that serves it', () => {
    expect(document).toMatchObject({
      info: {
        title: 'Console Cloud π Native',
        description: expect.stringContaining(tokenHeaderName),
        version: '1.2.3',
        contact: { email: 'contact@example.com' },
        license: { name: 'Apache 2.0' },
      },
      externalDocs: { url: expect.stringMatching(/^https:/) },
      servers: [{ url: '/' }],
    })
  })

  it('should describe the tag of every route', () => {
    const usedTags = new Set(listOperations(document).flatMap(({ operation }) => operation.tags ?? []))

    expect(document.tags?.map(({ name }) => name).toSorted()).toEqual([...usedTags].toSorted())
    for (const { name, description } of document.tags ?? []) {
      expect(description, name).toBeTruthy()
    }
  })

  it('should accept a DSO token or a Keycloak JWT', () => {
    expect(document.components?.securitySchemes).toEqual({
      dsoToken: expect.objectContaining({ type: 'apiKey', in: 'header', name: tokenHeaderName }),
      keycloakJwt: expect.objectContaining({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }),
    })
    expect(document.paths['/api/v1/zones'].post?.security).toEqual(expect.arrayContaining([{ dsoToken: [] }, { keycloakJwt: [] }]))
  })

  it('should describe every route', () => {
    const operations = listOperations(document)

    expect(operations.length).toBeGreaterThanOrEqual(79)
    for (const { key, operation } of operations) {
      expect(operation.summary, key).toBeTruthy()
      expect(operation.description, key).toBeTruthy()
    }
  })

  it('should describe every parameter and every field', () => {
    for (const { key, operation } of listOperations(document)) {
      for (const parameter of operation.parameters ?? []) {
        expect(parameter, key).toHaveProperty('description', expect.stringMatching(/./))
      }
    }
    // Terminus declares the body of a failed health check
    const undescribed = listUndescribedFields({ paths: document.paths, schemas: document.components?.schemas }, 'document')
      .filter(path => !path.includes('Terminus') && !path.includes('healthz.get.responses.503'))
    expect(undescribed).toEqual([])
  })

  it('should require no credential on a public route', () => {
    expect(document.paths['/api/v1/zones'].get).not.toHaveProperty('security')
  })

  it('should document what a route requires from its caller', () => {
    expect(document.paths['/api/v1/zones'].post).toMatchObject({
      'x-user-types': ['human'],
      'x-admin-permissions': ['ManageZones'],
    })
    expect(document.paths['/api/v2/projects/{projectId}/environments'].post).toMatchObject({
      'x-project-permission': ['ManageEnvironments'],
      'x-project-status': ['initializing', 'created', 'failed', 'warning'],
      'x-project-locked': 'false',
    })
  })

  it('should document the responses the client expects', () => {
    for (const { key, operation } of listOperations(document)) {
      const responses = Object.entries(routes.get(key)?.responses ?? {})

      expect(responses, key).not.toHaveLength(0)
      for (const [status, schema] of responses) {
        expect(operation.responses, key).toHaveProperty(status)
        if (schema instanceof z.ZodType) {
          expect(operation.responses[status], `${key} ${status}`).toHaveProperty(['content', 'application/json', 'schema'], toDocumentedSchema(schema))
        }
      }
    }
  })

  it('should document the errors NestJS answers with', async () => {
    const errors = [new ForbiddenException(), new NotFoundException('Projet introuvable'), new BadRequestException(['name: requis'])]
    const unknownRoute = await app.inject('/unknown')

    for (const body of [...errors.map(error => error.getResponse()), unknownRoute.json()]) {
      expect(ErrorSchema.strict().parse(body)).toEqual(body)
    }
  })

  it('should describe every error and illustrate it with a body of its status', () => {
    const errorContent = z.object({
      example: ErrorSchema.optional(),
      examples: z.record(z.string(), z.object({ value: ErrorSchema })).default({}),
    })

    for (const { key, operation } of listOperations(document)) {
      for (const [status, response] of Object.entries(operation.responses).filter(([status]) => Number(status) >= 400)) {
        expect(response, `${key} ${status}`).toHaveProperty('description', expect.stringMatching(/./))
        const content = response && 'content' in response ? response.content?.['application/json'] : undefined
        // The health check and the service chains answer some errors with a body of their own
        if (JSON.stringify(content?.schema) !== JSON.stringify(toDocumentedSchema(ErrorSchema))) continue

        const { example, examples } = errorContent.parse(content)
        const statusCodes = [...example ? [example] : [], ...Object.values(examples).map(({ value }) => value)].map(body => body.statusCode)
        expect([...new Set(statusCodes)], `${key} ${status}`).toEqual([Number(status)])
      }
    }
  })

  it('should document the body and the query every contract validates', () => {
    for (const { key, operation } of listOperations(document)) {
      const route = routes.get(key)
      if (route && 'body' in route && route.body instanceof z.ZodType) {
        expect(operation.requestBody, key).toHaveProperty('content.application/json.schema')
      }
      if (route?.query instanceof z.ZodType) {
        expect(operation.parameters, key).toContainEqual(expect.objectContaining({ in: 'query' }))
      }
    }
  })

  it('should document every path parameter', () => {
    for (const { key, operation } of listOperations(document)) {
      for (const [, name] of key.matchAll(/\{(\w+)\}/g)) {
        expect(operation.parameters, key).toContainEqual(expect.objectContaining({ in: 'path', name, schema: expect.objectContaining({ type: 'string' }) }))
      }
    }
  })

  it('should not require the optional query parameters', () => {
    expect(document.paths['/api/v1/admin/tokens'].get?.parameters).toContainEqual(expect.objectContaining({ name: 'withRevoked', required: false }))
  })

  it('should document the status each handler answers with', () => {
    for (const controller of controllers) {
      for (const name of Object.getOwnPropertyNames(controller.prototype)) {
        const handler = controller.prototype[name]
        const status = Reflect.getMetadata(HTTP_CODE_METADATA, handler)
        if (status) expect(Object.keys(Reflect.getMetadata('swagger/apiResponse', handler)), `${controller.name}.${name}`).toContain(String(status))
      }
    }
  })

  it('should only reference schemas the document defines', () => {
    const references = [...JSON.stringify(document).matchAll(/"\$ref":"#\/components\/schemas\/([^"]+)"/g)].map(([, name]) => name)

    const names = Object.keys(document.components?.schemas ?? {})

    expect(names).toEqual(expect.arrayContaining(references))
    // Zod numbers the recursive schemas that have no id: two of them would clash
    expect(names.filter(name => name.startsWith('__schema'))).toEqual([])
  })

  it('should serve the Swagger UI', async () => {
    const page = await app.inject(new URL(swaggerUiPath, 'http://localhost').pathname)
    const script = await app.inject(new URL(`${swaggerUiPath}/swagger-ui-bundle.js`, 'http://localhost').pathname)

    expect(page.statusCode).toBe(200)
    expect(script.statusCode).toBe(200)
  })
})
