import type { ConfigType } from '@nestjs/config'
import type { TestingModule } from '@nestjs/testing'
import KcAdminClient from '@keycloak/keycloak-admin-client'
import { ScheduleModule } from '@nestjs/schedule'
import { Test } from '@nestjs/testing'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { keycloakConfigFactory } from '../../../config/keycloak.config'
import { KEYCLOAK_ADMIN_CLIENT, KeycloakClientService } from './keycloak-client.service'
import { KeycloakGroupCollisionError } from './keycloak-error'
import { ADMIN_TOKEN_REFRESH_INTERVAL_MS } from './keycloak.constants'

const keycloakUrl = 'https://keycloak.internal'
const projectRealm = 'project-realm'
// The only handled token endpoint is the master realm's: a token request
// against any other realm is unhandled and fails the test, which enforces
// the realm pinning of authenticate()
const tokenUrl = `${keycloakUrl}/realms/master/protocol/openid-connect/token`
const childrenUrl = `${keycloakUrl}/admin/realms/${projectRealm}/groups/:parentId/children`

const server = setupServer()

function useTokenEndpoint({ rejectGrant = () => false }: { rejectGrant?: (grantType: string | null) => boolean } = {}) {
  const tokenRequests: URLSearchParams[] = []
  let issued = 0
  server.use(
    http.post(tokenUrl, async ({ request }) => {
      const body = new URLSearchParams(await request.text())
      tokenRequests.push(body)
      if (rejectGrant(body.get('grant_type'))) {
        return HttpResponse.json({ error: 'invalid_grant' }, { status: 401 })
      }
      issued++
      return HttpResponse.json({ access_token: `access-token-${issued}`, refresh_token: `refresh-token-${issued}`, expires_in: 60 })
    }),
  )
  return tokenRequests
}

function createKeycloakClientServiceTestingModule(config: Partial<ConfigType<typeof keycloakConfigFactory>> = {}) {
  return Test.createTestingModule({
    imports: [ScheduleModule.forRoot()],
    providers: [
      KeycloakClientService,
      { provide: KEYCLOAK_ADMIN_CLIENT, useValue: new KcAdminClient({ baseUrl: keycloakUrl }) },
      {
        provide: keycloakConfigFactory.KEY,
        useValue: mockDeep<ConfigType<typeof keycloakConfigFactory>>({
          realm: projectRealm,
          admin: 'admin',
          adminPassword: 'admin-password',
          adminClientId: 'admin-cli',
          ...config,
        }),
      },
    ],
  })
}

describe('keycloakClientService authentication lifecycle', () => {
  let module: TestingModule
  let client: KcAdminClient

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  beforeEach(async () => {
    vi.useFakeTimers()
    module = await createKeycloakClientServiceTestingModule().compile()
    client = module.get(KEYCLOAK_ADMIN_CLIENT)
  })
  afterEach(async () => {
    // close() re-runs init() on a module whose init() already failed; swallow
    // that rethrow so the "initial authentication fails" test can clean up
    await module.close().catch(() => {})
    server.resetHandlers()
    vi.useRealTimers()
  })
  afterAll(() => server.close())

  it('should authenticate with the password grant then switch to the project realm', async () => {
    const tokenRequests = useTokenEndpoint()

    await module.init()

    expect(tokenRequests).toHaveLength(1)
    expect(Object.fromEntries(tokenRequests[0])).toMatchObject({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: 'admin',
      password: 'admin-password',
    })
    expect(client.accessToken).toBe('access-token-1')
    expect(client.realmName).toBe(projectRealm)
  })

  it('should refresh the token periodically with the rotated refresh token so it never expires', async () => {
    const tokenRequests = useTokenEndpoint()
    await module.init()

    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS)
    expect(tokenRequests).toHaveLength(2)
    expect(Object.fromEntries(tokenRequests[1])).toMatchObject({
      grant_type: 'refresh_token',
      client_id: 'admin-cli',
      refresh_token: 'refresh-token-1',
    })

    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS)
    expect(tokenRequests).toHaveLength(3)
    expect(tokenRequests[2].get('refresh_token')).toBe('refresh-token-2')
    expect(client.accessToken).toBe('access-token-3')
    expect(client.realmName).toBe(projectRealm)
  })

  it('should fall back to a full re-authentication when the refresh grant fails', async () => {
    const tokenRequests = useTokenEndpoint({ rejectGrant: grantType => grantType === 'refresh_token' })
    await module.init()

    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS)

    expect(tokenRequests.map(body => body.get('grant_type'))).toEqual(['password', 'refresh_token', 'password'])
    expect(client.accessToken).toBe('access-token-2')
    expect(client.realmName).toBe(projectRealm)
  })

  it('should keep refreshing and restore the project realm when both grants fail', async () => {
    let keycloakIsDown = false
    const tokenRequests = useTokenEndpoint({ rejectGrant: () => keycloakIsDown })
    await module.init()

    keycloakIsDown = true
    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS)
    expect(tokenRequests.map(body => body.get('grant_type'))).toEqual(['password', 'refresh_token', 'password'])
    expect(client.realmName).toBe(projectRealm)

    keycloakIsDown = false
    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS)
    expect(tokenRequests).toHaveLength(4)
    expect(tokenRequests[3].get('grant_type')).toBe('refresh_token')
    expect(client.accessToken).toBe('access-token-2')
  })

  it('should stop refreshing the token on module destroy', async () => {
    const tokenRequests = useTokenEndpoint()
    await module.init()
    expect(tokenRequests).toHaveLength(1)

    await module.close()

    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS * 3)
    expect(tokenRequests).toHaveLength(1)
  })

  it('should rethrow when the initial authentication fails', async () => {
    const tokenRequests = useTokenEndpoint({ rejectGrant: () => true })

    await expect(module.init()).rejects.toThrow('invalid_grant')
    expect(client.realmName).toBe('master')

    await vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS * 2)
    expect(tokenRequests).toHaveLength(1)
  })

  it('should keep the project realm on the shared client while a token refresh is in flight (#2452)', async () => {
    const service = module.get(KeycloakClientService)
    useTokenEndpoint()
    await module.init()

    let releaseToken!: () => void
    const tokenStarted = new Promise<void>((resolveTokenStarted) => {
      server.use(
        http.post(tokenUrl, () => {
          resolveTokenStarted()
          return new Promise((resolve) => {
            releaseToken = () => resolve(HttpResponse.json({ access_token: 'access-token-rotated', refresh_token: 'refresh-token-rotated', expires_in: 60 }))
          })
        }, { once: true }),
        http.get(childrenUrl, () => HttpResponse.json([{ id: 'sub-id', name: 'sub', path: '/parent/sub' }])),
      )
    })

    const refreshed = vi.advanceTimersByTimeAsync(ADMIN_TOKEN_REFRESH_INTERVAL_MS)
    await tokenStarted

    // The refresh window is open here: the shared client's realm must stay the
    // project realm, and a concurrent subgroups listing must be served from it
    // (the pre-fix code mutated realmName to master, 404-ing these requests)
    expect(client.realmName).toBe(projectRealm)
    const subgroups = []
    for await (const subgroup of service.getSubGroups('parent-id')) {
      subgroups.push(subgroup)
    }
    expect(subgroups).toHaveLength(1)

    releaseToken()
    await refreshed
    expect(client.accessToken).toBe('access-token-rotated')
    expect(client.realmName).toBe(projectRealm)
  })
})

describe('ensureSubGroupByName', () => {
  let module: TestingModule
  let service: KeycloakClientService

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  beforeEach(async () => {
    module = await createKeycloakClientServiceTestingModule().compile()
    service = module.get(KeycloakClientService)
    useTokenEndpoint()
    await module.init()
  })
  afterEach(async () => {
    await module.close()
    server.resetHandlers()
  })
  afterAll(() => server.close())

  it('should return the existing subgroup without creating it', async () => {
    // No POST handler: a create attempt would fail the test
    server.use(
      http.get(childrenUrl, ({ params }) => {
        expect(params.parentId).toBe('parent-id')
        return HttpResponse.json([{ id: 'sub-id', name: 'sub', path: '/parent/sub' }])
      }),
    )

    const result = await service.ensureSubGroupByName('parent-id', 'sub')

    expect(result).toMatchObject({ id: 'sub-id', name: 'sub', path: '/parent/sub' })
  })

  it('should create the subgroup and re-fetch its representation when it does not exist', async () => {
    server.use(
      http.get(childrenUrl, () => HttpResponse.json([]), { once: true }),
      http.get(childrenUrl, () => HttpResponse.json([{ id: 'created-id', name: 'sub', path: '/parent/sub' }])),
      http.post(childrenUrl, async ({ request, params }) => {
        expect(params.parentId).toBe('parent-id')
        expect(await request.json()).toEqual({ name: 'sub' })
        return new HttpResponse(null, {
          status: 201,
          headers: { location: `${keycloakUrl}/admin/realms/${projectRealm}/groups/created-id` },
        })
      }),
    )

    const result = await service.ensureSubGroupByName('parent-id', 'sub')

    expect(result).toEqual({ id: 'created-id', name: 'sub', path: '/parent/sub' })
  })

  it('should re-fetch the subgroup when a concurrent creation causes a 409', async () => {
    server.use(
      http.get(childrenUrl, () => HttpResponse.json([]), { once: true }),
      http.get(childrenUrl, () => HttpResponse.json([{ id: 'concurrent-id', name: 'sub', path: '/parent/sub' }])),
      http.post(childrenUrl, () =>
        HttpResponse.json({ errorMessage: 'Sibling group named \'sub\' already exists.' }, { status: 409 })),
    )

    const result = await service.ensureSubGroupByName('parent-id', 'sub')

    expect(result).toMatchObject({ id: 'concurrent-id', name: 'sub' })
  })

  it('should raise a keycloakGroupCollisionError when the subgroup still cannot be found after a 409', async () => {
    server.use(
      http.get(childrenUrl, () => HttpResponse.json([])),
      http.post(childrenUrl, () =>
        HttpResponse.json({ errorMessage: 'Sibling group named \'sub\' already exists.' }, { status: 409 })),
    )

    const error: unknown = await service.ensureSubGroupByName('parent-id', 'sub').then(() => null, (e: unknown) => e)
    expect(error).toBeInstanceOf(KeycloakGroupCollisionError)
    expect((error as KeycloakGroupCollisionError).getStatus()).toBe(409)
    expect((error as KeycloakGroupCollisionError).operation).toBe('ensureSubGroupByName')
    expect(((error as KeycloakGroupCollisionError).cause as Error).message).toContain('Sibling group named')
  })

  it('should rethrow non-409 errors without re-fetching', async () => {
    let listCalls = 0
    server.use(
      http.get(childrenUrl, () => {
        listCalls++
        return HttpResponse.json([])
      }),
      http.post(childrenUrl, () =>
        HttpResponse.json({ error: 'unauthorized' }, { status: 401 })),
    )

    await expect(service.ensureSubGroupByName('parent-id', 'sub')).rejects.toThrow('unauthorized')
    expect(listCalls).toBe(1)
  })
})

describe('deleteGroup', () => {
  let module: TestingModule
  let service: KeycloakClientService

  const groupUrl = `${keycloakUrl}/admin/realms/${projectRealm}/groups/:id`

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  beforeEach(async () => {
    module = await createKeycloakClientServiceTestingModule().compile()
    service = module.get(KeycloakClientService)
    useTokenEndpoint()
    await module.init()
  })
  afterEach(async () => {
    await module.close()
    server.resetHandlers()
  })
  afterAll(() => server.close())

  it('should delete a group without subgroups', async () => {
    const delGroup = vi.fn(() => HttpResponse.text(null, { status: 204 }))
    server.use(
      http.get(childrenUrl, () => HttpResponse.json([])),
      http.delete(groupUrl, delGroup),
    )

    await service.deleteGroup('group-id')

    expect(delGroup).toHaveBeenCalledTimes(1)
  })

  it('should delete subgroups before the parent to avoid the Keycloak 26.7.0 HTTP 500 on non-empty groups', async () => {
    const deleted: string[] = []
    // Only the parent returns a child; the child itself has no children
    server.use(
      http.get(childrenUrl, ({ params }) =>
        params.parentId === 'parent-id'
          ? HttpResponse.json([{ id: 'child-id', name: 'child' }])
          : HttpResponse.json([])),
      http.delete(groupUrl, ({ params }) => {
        deleted.push(params.id as string)
        return HttpResponse.text(null, { status: 204 })
      }),
    )

    await service.deleteGroup('parent-id')

    expect(deleted).toEqual(['child-id', 'parent-id'])
  })

  it('should swallow a 404 as the group is already gone', async () => {
    server.use(
      http.get(childrenUrl, () => HttpResponse.json([])),
      http.delete(groupUrl, () => HttpResponse.json({ error: 'Not found' }, { status: 404 })),
    )

    await expect(service.deleteGroup('gone-id')).resolves.toBeUndefined()
  })

  it('should swallow a 500 on delete when the group is gone on re-fetch (concurrent deletion)', async () => {
    // Keycloak 26.7.0 answers 500 unknown_error instead of 404 when the deletion
    // races another deletion of the same group
    server.use(
      http.get(childrenUrl, () => HttpResponse.json([])),
      http.delete(groupUrl, () => HttpResponse.json({ error: 'unknown_error' }, { status: 500 })),
      http.get(groupUrl, () => HttpResponse.json({ error: 'Not found' }, { status: 404 })),
    )

    await expect(service.deleteGroup('raced-id')).resolves.toBeUndefined()
  })
})

describe('ensureGroupByPath root resolution (issue #2518)', () => {
  let module: TestingModule
  let service: KeycloakClientService

  const groupsUrl = `${keycloakUrl}/admin/realms/${projectRealm}/groups`
  const rootChildrenUrl = `${keycloakUrl}/admin/realms/${projectRealm}/groups/root-id/children`

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  beforeEach(async () => {
    module = await createKeycloakClientServiceTestingModule().compile()
    service = module.get(KeycloakClientService)
    useTokenEndpoint()
    await module.init()
  })
  afterEach(async () => {
    await module.close()
    server.resetHandlers()
  })
  afterAll(() => server.close())

  it('should resolve the root group by exact path, not a same-named subgroup elsewhere', async () => {
    // A subgroup at a different path shares the slug name; the name-fallback
    // must not pick it up as the project root (was the #2518 bug).
    server.use(
      http.get(groupsUrl, () => HttpResponse.json([
        { id: 'wrong-id', name: 'myproject', path: '/console/other/myproject' },
        { id: 'root-id', name: 'myproject', path: '/myproject' },
      ])),
      http.get(rootChildrenUrl, () => HttpResponse.json([])),
    )

    const result = await service.ensureGroupByPath('/myproject')

    expect(result).toMatchObject({ id: 'root-id', path: '/myproject' })
  })

  it('should create the root group when only a wrong-path subgroup matches the name', async () => {
    let created = false
    server.use(
      http.get(groupsUrl, () => HttpResponse.json(
        created
          ? [{ id: 'created-id', name: 'myproject', path: '/myproject' }]
          : [{ id: 'wrong-id', name: 'myproject', path: '/console/other/myproject' }],
      )),
      http.post(groupsUrl, async ({ request }) => {
        expect(await request.json()).toEqual({ name: 'myproject' })
        created = true
        return new HttpResponse(null, {
          status: 201,
          headers: { location: `${keycloakUrl}/admin/realms/${projectRealm}/groups/created-id` },
        })
      }),
      http.get(rootChildrenUrl, () => HttpResponse.json([])),
    )

    const result = await service.ensureGroupByPath('/myproject')

    expect(result).toMatchObject({ id: 'created-id', path: '/myproject' })
  })

  it('should re-fetch the existing root group when a concurrent creation causes a 409', async () => {
    // Two initial reads (getGroupByPath then the line-187 re-read) see no root
    // group; the create then races a concurrent sync and 409s, after which the
    // existing root group is re-fetched and returned (issue #2618).
    server.use(
      http.get(groupsUrl, () => HttpResponse.json([]), { once: true }),
      http.get(groupsUrl, () => HttpResponse.json([{ id: 'concurrent-root-id', name: 'myproject', path: '/myproject' }])),
      http.post(groupsUrl, () =>
        HttpResponse.json({ errorMessage: 'Top level groups must have unique names' }, { status: 409 })),
      http.get(rootChildrenUrl, () => HttpResponse.json([])),
    )

    const result = await service.ensureGroupByPath('/myproject')

    expect(result).toMatchObject({ id: 'concurrent-root-id', path: '/myproject' })
  })
})
