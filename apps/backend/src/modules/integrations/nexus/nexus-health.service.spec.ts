import type { ConfigType } from '@nestjs/config'
import { HttpStatus } from '@nestjs/common'
import { HealthIndicatorService } from '@nestjs/terminus'
import { Test } from '@nestjs/testing'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { nexusConfigFactory } from '../../../config/nexus.config'
import { NexusHealthService } from './nexus-health.service'

const nexusUrl = 'https://nexus.internal'

const server = setupServer()

describe('nexusHealthService', () => {
  let service: NexusHealthService

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

  beforeEach(async () => {
    const config = mockDeep<ConfigType<typeof nexusConfigFactory>>({
      url: nexusUrl,
      internalUrl: undefined,
      admin: 'admin',
      adminPassword: 'password',
      secretExposeInternalUrl: false,
    })

    const module = await Test.createTestingModule({
      providers: [
        NexusHealthService,
        { provide: nexusConfigFactory.KEY, useValue: config },
        HealthIndicatorService,
      ],
    }).compile()

    service = module.get(NexusHealthService)
  })
  afterEach(() => server.resetHandlers())
  afterAll(() => server.close())

  it('reports up when Nexus answers below 5xx', async () => {
    let authorization: string | null | undefined
    server.use(http.get(`${nexusUrl}/service/rest/v1/status`, ({ request }) => {
      authorization = request.headers.get('authorization')
      return HttpResponse.json({}, { status: HttpStatus.OK })
    }))

    await expect(service.check()).resolves.toEqual({ nexus: { status: 'up', httpStatus: HttpStatus.OK } })
    expect(authorization).toBe(`Basic ${Buffer.from('admin:password', 'utf8').toString('base64')}`)
  })

  it('uses internalUrl when configured', async () => {
    let requestedUrl: string | undefined
    server.use(http.get(`${nexusUrl}/service/rest/v1/status`, ({ request }) => {
      requestedUrl = request.url
      return HttpResponse.json({}, { status: HttpStatus.OK })
    }))

    const config = mockDeep<ConfigType<typeof nexusConfigFactory>>({
      url: 'https://nexus.public',
      internalUrl: nexusUrl,
      admin: 'admin',
      adminPassword: 'password',
      secretExposeInternalUrl: false,
    })
    const module = await Test.createTestingModule({
      providers: [
        NexusHealthService,
        { provide: nexusConfigFactory.KEY, useValue: config },
        HealthIndicatorService,
      ],
    }).compile()
    service = module.get(NexusHealthService)

    await service.check()

    expect(requestedUrl).toBe(`${nexusUrl}/service/rest/v1/status`)
  })

  it('reports down when Nexus answers with a 5xx', async () => {
    server.use(http.get(`${nexusUrl}/service/rest/v1/status`, () => HttpResponse.json({}, { status: HttpStatus.SERVICE_UNAVAILABLE })))

    await expect(service.check()).resolves.toEqual({ nexus: { status: 'down', httpStatus: HttpStatus.SERVICE_UNAVAILABLE } })
  })

  it('reports down with the cause when the request fails', async () => {
    server.use(http.get(`${nexusUrl}/service/rest/v1/status`, () => HttpResponse.error()))

    await expect(service.check()).resolves.toMatchObject({
      nexus: { message: 'Failed to fetch' },
    })
  })
})
