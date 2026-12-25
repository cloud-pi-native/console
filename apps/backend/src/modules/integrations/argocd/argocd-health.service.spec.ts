import type { ConfigType } from '@nestjs/config'
import { HttpStatus } from '@nestjs/common'
import { HealthIndicatorService } from '@nestjs/terminus'
import { Test } from '@nestjs/testing'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { argocdConfigFactory } from '../../../config/argocd.config'
import { ArgoCDHealthService } from './argocd-health.service'

const argocdUrl = 'https://argocd.internal'

const server = setupServer()

describe('argocdHealthService', () => {
  let service: ArgoCDHealthService

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

  beforeEach(async () => {
    const config = mockDeep<ConfigType<typeof argocdConfigFactory>>({
      namespace: 'argocd',
      url: argocdUrl,
      internalUrl: undefined,
      extraRepositories: [],
      sharedSourceRepositories: [],
      dsoEnvChartVersion: '1.0.0',
      dsoNsChartVersion: '1.0.0',
      vaultDeployVaultConnectionInNs: false,
    })

    const module = await Test.createTestingModule({
      providers: [
        ArgoCDHealthService,
        { provide: argocdConfigFactory.KEY, useValue: config },
        HealthIndicatorService,
      ],
    }).compile()

    service = module.get(ArgoCDHealthService)
  })
  afterEach(() => server.resetHandlers())
  afterAll(() => server.close())

  it('reports up when ArgoCD answers below 5xx', async () => {
    server.use(http.get(`${argocdUrl}/api/version`, () => HttpResponse.json({ Version: 'v3.0.0' }, { status: HttpStatus.OK })))

    await expect(service.check()).resolves.toEqual({ argocd: { status: 'up', httpStatus: HttpStatus.OK } })
  })

  it('uses internalUrl when configured', async () => {
    let requestedUrl: string | undefined
    server.use(http.get(`${argocdUrl}/api/version`, ({ request }) => {
      requestedUrl = request.url
      return HttpResponse.json({}, { status: HttpStatus.OK })
    }))

    const config = mockDeep<ConfigType<typeof argocdConfigFactory>>({
      namespace: 'argocd',
      url: 'https://argocd.public',
      internalUrl: argocdUrl,
      extraRepositories: [],
      sharedSourceRepositories: [],
      dsoEnvChartVersion: '1.0.0',
      dsoNsChartVersion: '1.0.0',
      vaultDeployVaultConnectionInNs: false,
    })
    const module = await Test.createTestingModule({
      providers: [
        ArgoCDHealthService,
        { provide: argocdConfigFactory.KEY, useValue: config },
        HealthIndicatorService,
      ],
    }).compile()
    service = module.get(ArgoCDHealthService)

    await service.check()

    expect(requestedUrl).toBe(`${argocdUrl}/api/version`)
  })

  it('reports down when ArgoCD answers with a 5xx', async () => {
    server.use(http.get(`${argocdUrl}/api/version`, () => HttpResponse.json({}, { status: HttpStatus.SERVICE_UNAVAILABLE })))

    await expect(service.check()).resolves.toEqual({ argocd: { status: 'down', httpStatus: HttpStatus.SERVICE_UNAVAILABLE } })
  })

  it('reports down with the cause when the request fails', async () => {
    server.use(http.get(`${argocdUrl}/api/version`, () => HttpResponse.error()))

    await expect(service.check()).resolves.toMatchObject({
      argocd: { message: 'Failed to fetch' },
    })
  })
})
