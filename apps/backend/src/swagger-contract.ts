import type { OpenAPIObject } from '@nestjs/swagger'
import type { ZodTypeAny } from 'zod'
import { STATUS_CODES } from 'node:http'
import { zodToJsonSchema } from 'zod-to-json-schema'
import { exampleFromSchema } from './swagger-examples'

type Schema = Record<string, any>
type OperationObject = NonNullable<OpenAPIObject['paths'][string]['get']>
type ParameterOrReference = NonNullable<OperationObject['parameters']>[number]
type ParameterObject = Extract<ParameterOrReference, { in: string }>
type ResponseObject = Extract<OperationObject['responses'][string], { description: string }>

// The subset of a ts-rest route that the documentation needs.
export interface ContractRoute {
  method: string
  path: string
  summary?: string
  description?: string
  pathParams?: unknown
  query?: unknown
  body?: unknown
  contentType?: string
  responses: Record<string | number, unknown>
}

const httpMethods = ['get', 'post', 'put', 'patch', 'delete'] as const

function isContractRoute(value: unknown): value is ContractRoute {
  return typeof value === 'object' && value !== null
    && typeof (value as ContractRoute).method === 'string'
    && typeof (value as ContractRoute).path === 'string'
    && typeof (value as ContractRoute).responses === 'object'
}

function isZodType(value: unknown): value is ZodTypeAny {
  return typeof value === 'object' && value !== null
    && '_def' in value
    && typeof (value as ZodTypeAny).safeParse === 'function'
}

// '/api/v1/projects/:projectId' -> '/api/v1/projects/{projectId}'
export function toOpenApiPath(path: string): string {
  return path.replace(/:(\w+)/g, '{$1}')
}

function routeKey(method: string, path: string): string {
  return `${method.toLowerCase()} ${path}`
}

// Flattens a (nested) ts-rest router into "<method> <OpenAPI path>" -> route.
export function collectContractRoutes(router: unknown, routes = new Map<string, ContractRoute>()): Map<string, ContractRoute> {
  if (isContractRoute(router)) {
    routes.set(routeKey(router.method, toOpenApiPath(router.path)), router)
  } else if (typeof router === 'object' && router !== null) {
    for (const child of Object.values(router)) collectContractRoutes(child, routes)
  }
  return routes
}

export function zodToOpenApiSchema(schema: ZodTypeAny): Schema {
  const { $schema: _, ...jsonSchema } = zodToJsonSchema(schema, { target: 'openApi3', $refStrategy: 'none' }) as Schema
  return jsonSchema
}

function objectProperties(schema: Schema): { properties: Record<string, Schema>, required: string[] } {
  return { properties: schema.properties ?? {}, required: schema.required ?? [] }
}

function parametersFromZod(zodSchema: unknown, location: 'path' | 'query'): ParameterObject[] {
  if (!isZodType(zodSchema)) return []
  const { properties, required } = objectProperties(zodToOpenApiSchema(zodSchema))
  return Object.entries(properties).map(([name, schema]) => {
    const { description, ...propertySchema } = schema
    const parameter: ParameterObject = {
      name,
      in: location,
      required: location === 'path' || required.includes(name),
      schema: propertySchema,
      example: exampleFromSchema(schema, name),
    }
    if (description) parameter.description = description
    return parameter
  })
}

function mergeParameters(existing: ParameterOrReference[] | undefined, fromContract: ParameterObject[]) {
  const contractKeys = new Set(fromContract.map(parameter => `${parameter.in}:${parameter.name}`))
  const kept = (existing ?? []).filter(parameter => !('in' in parameter) || !contractKeys.has(`${parameter.in}:${parameter.name}`))
  return [...fromContract, ...kept]
}

function jsonContent(zodSchema: ZodTypeAny, example?: unknown) {
  const schema = zodToOpenApiSchema(zodSchema)
  return { schema, example: example ?? exampleFromSchema(schema) }
}

function responseFromContract(status: string, response: unknown): ResponseObject {
  const description = STATUS_CODES[Number(status)] ?? status
  if (!isZodType(response)) return { description }
  const errorExample = Number(status) >= 400 ? { message: description } : undefined
  return { description, content: { 'application/json': jsonContent(response, errorExample) } }
}

export function applyContractRoute(operation: OperationObject, route: ContractRoute): OperationObject {
  const enriched: OperationObject = { ...operation }
  if (route.summary) enriched.summary = route.summary
  if (route.description) enriched.description = route.description

  const parameters = [...parametersFromZod(route.pathParams, 'path'), ...parametersFromZod(route.query, 'query')]
  if (parameters.length) enriched.parameters = mergeParameters(operation.parameters, parameters)

  if (isZodType(route.body)) {
    enriched.requestBody = {
      required: true,
      content: { [route.contentType ?? 'application/json']: jsonContent(route.body) },
    }
  }

  const responses: OperationObject['responses'] = {}
  for (const [status, response] of Object.entries(route.responses)) {
    responses[status] = responseFromContract(status, response)
  }
  // Keep a status the controller returns but the contract forgot to list
  for (const [status, response] of Object.entries(operation.responses ?? {})) {
    if (!(status in responses)) responses[status] = response
  }
  enriched.responses = responses

  return enriched
}

// Documents every NestJS operation from the ts-rest route that shares its
// method and path; returns the operations no route matched.
export function applyContract(document: OpenAPIObject, routes: Map<string, ContractRoute>): string[] {
  const unmatched: string[] = []
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of httpMethods) {
      const operation = pathItem[method]
      if (!operation) continue
      const route = routes.get(routeKey(method, path))
      if (route) pathItem[method] = applyContractRoute(operation, route)
      else unmatched.push(routeKey(method, path))
    }
  }
  return unmatched
}
