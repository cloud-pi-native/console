import type { ConfigType } from '@nestjs/config'
import { HttpStatus } from '@nestjs/common'
import { HealthIndicatorService } from '@nestjs/terminus'
import { Test } from '@nestjs/testing'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { keycloakConfigFactory } from '../../../config/keycloak.config'
import { KeycloakHealthService } from './keycloak-health.service'

const keycloakUrl = 'https://keycloak.internal'
const openidConfigurationUrl = `${keycloakUrl}/realms/master/.well-known/openid-configuration`

const server = setupServer()

describe('keycloakHealthService', () => {
  let service: KeycloakHealthService

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

  beforeEach(async () => {
    const config = mockDeep<ConfigType<typeof keycloakConfigFactory>>({
      protocol: 'https',
      domain: 'keycloak.internal',
      realm: 'master',
      clientId: 'console',
      clientSecret: 'secret',
      admin: 'admin',
      adminPassword: 'password',
      adminClientId: 'admin-cli',
      redirectUri: `${keycloakUrl}/realms/master/protocol/openid-connect/redirection`,
      jwksCacheTtlMs: 300_000,
      openidConfigurationCacheTtlMs: 300_000,
      adminKcUserId: [],
      url: keycloakUrl,
      realmUrl: `${keycloakUrl}/realms/master`,
      openidConfigurationUrl,
    })

    const module = await Test.createTestingModule({
      providers: [
        KeycloakHealthService,
        { provide: keycloakConfigFactory.KEY, useValue: config },
        HealthIndicatorService,
      ],
    }).compile()

    service = module.get(KeycloakHealthService)
  })
  afterEach(() => server.resetHandlers())
  afterAll(() => server.close())

  it('reports up when Keycloak answers below 5xx', async () => {
    server.use(http.get(openidConfigurationUrl, () => HttpResponse.json({ issuer: `${keycloakUrl}/realms/master` }, { status: HttpStatus.OK })))

    await expect(service.check()).resolves.toEqual({ keycloak: { status: 'up', httpStatus: HttpStatus.OK } })
  })

  it('reports down when Keycloak answers with a 5xx', async () => {
    server.use(http.get(openidConfigurationUrl, () => HttpResponse.json({}, { status: HttpStatus.SERVICE_UNAVAILABLE })))

    await expect(service.check()).resolves.toEqual({ keycloak: { status: 'down', httpStatus: HttpStatus.SERVICE_UNAVAILABLE } })
  })

  it('reports down with the cause when the request fails', async () => {
    server.use(http.get(openidConfigurationUrl, () => HttpResponse.error()))

    await expect(service.check()).resolves.toMatchObject({
      keycloak: { message: 'Failed to fetch' },
    })
  })
})
