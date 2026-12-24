import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import { ErrorSchema } from '@cpn-console/shared'
import { Body, ConflictException, Controller, Get, Param, ParseUUIDPipe, Post, Query, UnauthorizedException } from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { Prisma } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { AllowedMethodsService } from './allowed-methods.service'
import { ExternalServiceError } from './external-service.error'
import { ProblemFilter } from './problem.filter'
import { problemMediaType } from './problem.utils'
import { ValidationPipe } from './validation.pipe'

const ItemSchema = z.object({ name: z.string(), labels: z.record(z.string(), z.string()).optional() })
const ItemQuerySchema = z.object({ limit: z.coerce.number().max(10).optional() })

class VaultDownError extends ExternalServiceError {}

const failures = new Map<string, () => unknown>([
  ['conflict', () => new ConflictException('Déjà pris')],
  ['login', () => new UnauthorizedException('Not authenticated')],
  ['unexpected', () => new Error('password is hunter2')],
  ['external', () => new VaultDownError('https://vault.internal refused')],
  ...['P2000', 'P2002', 'P2003', 'P2018', 'P2020', 'P2023', 'P2025', 'P2033', 'P1001'].map((code): [string, () => unknown] => [
    code,
    () => new Prisma.PrismaClientKnownRequestError('Invalid prisma.user.update() invocation', { code, clientVersion: 'x' }),
  ]),
])

@Controller('items')
class ItemController {
  @Get('fail/:kind')
  fail(@Param('kind') kind: string) {
    throw failures.get(kind)?.()
  }

  @Get()
  list(@Query({ schema: ItemQuerySchema }) query: z.infer<typeof ItemQuerySchema>) {
    return query
  }

  @Post()
  create(@Body({ schema: ItemSchema }) body: z.infer<typeof ItemSchema>) {
    return body
  }

  @Get(':itemId')
  get(@Param('itemId', ParseUUIDPipe) itemId: string) {
    return { itemId }
  }
}

describe('problemFilter', () => {
  let app: NestFastifyApplication

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ItemController],
      providers: [
        AllowedMethodsService,
        { provide: APP_FILTER, useClass: ProblemFilter },
        { provide: APP_PIPE, useClass: ValidationPipe },
      ],
    }).compile()
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { logger: false })
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })

  afterAll(() => app.close())

  async function requestProblem(request: Parameters<NestFastifyApplication['inject']>[0]) {
    const response = await app.inject(request)
    expect(response.headers['content-type']).toContain(problemMediaType)
    const problem = ErrorSchema.strict().parse(response.json())
    expect(problem.status).toBe(response.statusCode)
    return { problem, headers: response.headers }
  }

  it('should keep the status and the message of an HTTP exception', async () => {
    const { problem } = await requestProblem('/items/fail/conflict')

    expect(problem).toEqual({ type: 'urn:cpn:problem:conflict', title: 'Conflict', status: 409, detail: 'Déjà pris' })
  })

  it('should say how to authenticate', async () => {
    const { problem, headers } = await requestProblem('/items/fail/login')

    expect(problem.type).toBe('urn:cpn:problem:unauthenticated')
    expect(headers['www-authenticate']).toBe('Bearer realm="console"')
  })

  it.each([
    ['P2000', 400],
    ['P2002', 409],
    ['P2003', 409],
    ['P2018', 404],
    ['P2020', 400],
    ['P2023', 400],
    ['P2025', 404],
    ['P2033', 400],
    ['P1001', 500],
  ])('should answer the database error %s with %i, without its message', async (code, status) => {
    const { problem } = await requestProblem(`/items/fail/${code}`)

    expect(problem.status).toBe(status)
    expect(problem.detail).not.toContain('prisma')
  })

  it('should answer 502 when an external service fails, without its message', async () => {
    const { problem } = await requestProblem('/items/fail/external')

    expect(problem).toEqual({ type: 'urn:cpn:problem:external-service', title: 'Bad Gateway', status: 502, detail: 'Un service externe a échoué' })
  })

  it('should not reveal an unexpected error', async () => {
    const { problem } = await requestProblem('/items/fail/unexpected')

    expect(problem).toEqual({ type: 'urn:cpn:problem:internal', title: 'Internal Server Error', status: 500, detail: 'Une erreur interne est survenue' })
  })

  it('should point to every invalid value of a body', async () => {
    const { problem } = await requestProblem({ method: 'POST', url: '/items', payload: { labels: { 'a/b ~c': 1 } } })

    expect(problem).toMatchObject({ type: 'urn:cpn:problem:validation', status: 400 })
    expect(problem.errors?.map(({ pointer }) => pointer)).toEqual(['#/name', '#/labels/a~1b%20~0c'])
  })

  it('should limit the number of invalid values it lists', async () => {
    const labels = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`label-${index}`, index]))

    const { problem } = await requestProblem({ method: 'POST', url: '/items', payload: { name: 'item', labels } })

    expect(problem.errors).toHaveLength(50)
  })

  it('should name an invalid query parameter', async () => {
    const { problem } = await requestProblem('/items?limit=100')

    expect(problem.errors).toEqual([{ detail: expect.any(String), parameter: 'limit' }])
  })

  it('should refuse a malformed ID or body', async () => {
    const id = await requestProblem('/items/not-a-uuid')
    const body = await requestProblem({ method: 'POST', url: '/items', headers: { 'content-type': 'application/json' }, payload: '{bad' })

    expect([id.problem, body.problem]).toEqual([
      expect.objectContaining({ type: 'urn:cpn:problem:invalid-request', status: 400 }),
      expect.objectContaining({ type: 'urn:cpn:problem:invalid-request', status: 400 }),
    ])
  })

  it('should answer 415 to a body it cannot read', async () => {
    const { problem } = await requestProblem({ method: 'POST', url: '/items', headers: { 'content-type': 'text/csv' }, payload: 'a,b' })

    expect(problem).toMatchObject({ type: 'about:blank', status: 415 })
  })

  it('should tell an unknown path from an unknown method', async () => {
    const path = await requestProblem('/unknown')
    const method = await requestProblem({ method: 'DELETE', url: '/items?limit=1' })

    expect(path.problem.status).toBe(404)
    expect(method.problem.status).toBe(405)
    expect(method.headers.allow).toBe('GET, HEAD, POST')
  })
})
