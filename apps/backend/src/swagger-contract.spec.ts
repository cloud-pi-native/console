import type { OpenAPIObject } from '@nestjs/swagger'
import type { ContractRoute } from './swagger-contract'
import { getContract } from '@cpn-console/shared'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { applyContract, applyContractRoute, collectContractRoutes, toOpenApiPath } from './swagger-contract'

const ErrorSchema = z.object({ message: z.string().optional() })

const createZoneRoute: ContractRoute = {
  method: 'POST',
  path: '/api/v1/zones/:zoneId/clusters',
  summary: 'Create zone',
  description: 'Create new zone.',
  contentType: 'application/json',
  pathParams: z.object({ zoneId: z.string().uuid() }),
  query: z.object({ dryRun: z.enum(['true', 'false']).optional() }),
  body: z.object({ slug: z.string(), clusterIds: z.string().uuid().array() }),
  responses: {
    201: z.object({ id: z.string().uuid(), slug: z.string() }),
    204: null,
    403: ErrorSchema,
  },
}

describe('toOpenApiPath', () => {
  it('turns ts-rest path params into OpenAPI ones', () => {
    expect(toOpenApiPath('/api/v1/projects/:projectId/members/:userId')).toBe('/api/v1/projects/{projectId}/members/{userId}')
  })
})

describe('collectContractRoutes', () => {
  it('flattens nested routers by method and path', () => {
    const routes = collectContractRoutes({ Zones: { createZone: createZoneRoute } })
    expect([...routes.keys()]).toEqual(['post /api/v1/zones/{zoneId}/clusters'])
  })
})

describe('applyContractRoute', () => {
  const operation = applyContractRoute({
    operationId: 'ZoneController_create',
    parameters: [
      { name: 'zoneId', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'page', in: 'query', required: false, schema: { type: 'integer' } },
    ],
    responses: { 201: { description: '' }, 409: { description: 'Conflict' } },
  }, createZoneRoute)

  it('copies summary and description', () => {
    expect(operation).toMatchObject({ operationId: 'ZoneController_create', summary: 'Create zone', description: 'Create new zone.' })
  })

  it('documents path and query parameters with examples, keeping the others', () => {
    expect(operation.parameters).toEqual([
      expect.objectContaining({ name: 'zoneId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, example: expect.any(String) }),
      expect.objectContaining({ name: 'dryRun', in: 'query', required: false, example: 'true' }),
      { name: 'page', in: 'query', required: false, schema: { type: 'integer' } },
    ])
  })

  it('documents the request body with an example', () => {
    expect(operation.requestBody).toEqual({
      required: true,
      content: {
        'application/json': {
          schema: expect.objectContaining({ type: 'object', required: ['slug', 'clusterIds'] }),
          example: { slug: 'exemple', clusterIds: [expect.any(String)] },
        },
      },
    })
  })

  it('documents every response, keeping those only the controller declares', () => {
    expect(operation.responses).toEqual({
      201: { description: 'Created', content: { 'application/json': expect.objectContaining({ example: { id: expect.any(String), slug: 'exemple' } }) } },
      204: { description: 'No Content' },
      403: { description: 'Forbidden', content: { 'application/json': expect.objectContaining({ example: { message: 'Forbidden' } }) } },
      409: { description: 'Conflict' },
    })
  })
})

describe('applyContract', () => {
  it('reports the operations no route matches', () => {
    const document = {
      openapi: '3.0.0',
      info: { title: 'test', version: '1' },
      paths: {
        '/api/v1/zones/{zoneId}/clusters': { post: { responses: {} } },
        '/api/v1/unknown': { get: { responses: {} } },
      },
    } as OpenAPIObject
    expect(applyContract(document, collectContractRoutes({ createZoneRoute }))).toEqual(['get /api/v1/unknown'])
    expect(document.paths['/api/v1/zones/{zoneId}/clusters'].post?.summary).toBe('Create zone')
  })
})

describe('console contracts', () => {
  it('give every route a summary and a description', async () => {
    const routes = collectContractRoutes(await getContract())
    const undocumented = [...routes].filter(([, route]) => !route.summary || !route.description).map(([key]) => key)
    expect(undocumented).toEqual([])
  })
})
