import type { ConfigType } from '@nestjs/config'
import type { DeepMockProxy } from 'vitest-mock-extended'
import type { AddPermissionGroupParams, CreateAuthorizationsGroupsParams, CreatePermissionTemplateParams, CreateProjectParams, CreateUserParams, DeactivateUserParams, RevokeUserTokenParams } from './sonarqube-client.service'
import { faker } from '@faker-js/faker'
import { Test } from '@nestjs/testing'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { sonarqubeConfigFactory } from '../../../config/sonarqube.config'
import { getAll } from '../../../utils/iterable.utils'
import { SonarqubeClientService } from './sonarqube-client.service'
import { SonarqubeHttpClientService } from './sonarqube-http-client.service'
import { makeSonarqubeGeneratedToken, makeSonarqubeGroup, makeSonarqubePaging, makeSonarqubeProject, makeSonarqubeUser } from './sonarqube-testing.utils'
import { SONARQUBE_PAGE_SIZE } from './sonarqube.constants'

const sonarUrl = 'https://sonarqube.internal'
const sonarToken = 'my-token'
const sonarAuthHeader = `Bearer ${sonarToken}`

const server = setupServer()

describe('sonarqubeClientService', () => {
  let service: SonarqubeClientService
  let config: DeepMockProxy<ConfigType<typeof sonarqubeConfigFactory>>

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  beforeEach(async () => {
    config = mockDeep<ConfigType<typeof sonarqubeConfigFactory>>({
      apiToken: sonarToken,
      url: sonarUrl,
      internalUrl: undefined,
    })

    const module = await Test.createTestingModule({
      providers: [
        SonarqubeClientService,
        SonarqubeHttpClientService,
        { provide: sonarqubeConfigFactory.KEY, useValue: config },
      ],
    }).compile()

    service = module.get(SonarqubeClientService)
  })
  afterEach(() => server.resetHandlers())
  afterAll(() => server.close())

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('userGroupsSearch', () => {
    it('should GET api/v2/authorizations/groups with auth and v2 pagination params', async () => {
      const group = makeSonarqubeGroup({ name: 'my-group' })
      server.use(
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, ({ request }) => {
          expect(request.headers.get('authorization')).toBe(sonarAuthHeader)
          const params = new URL(request.url).searchParams
          expect(params.get('q')).toBe('my-group')
          expect(params.get('page')).toBe('2')
          expect(params.get('pageSize')).toBe('10')
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [group] })
        }),
      )
      const result = await service.searchAuthorizationsGroups({ q: 'my-group', page: 2, pageSize: 10 })
      expect(result.groups).toEqual([group])
    })
  })

  describe('userGroupsCreate', () => {
    it('should POST api/v2/authorizations/groups with a JSON body', async () => {
      server.use(
        http.post(`${sonarUrl}/api/v2/authorizations/groups`, async ({ request }) => {
          expect(request.headers.get('content-type')).toBe('application/json')
          expect(await request.json()).toMatchObject({ name: 'new-group' })
          return HttpResponse.json({ id: faker.string.uuid(), name: 'new-group' }, { status: 201 })
        }),
      )
      await expect(service.ensureAuthorizationsGroups({ name: 'new-group' })).resolves.not.toThrow()
    })
  })

  describe('userGroupsDelete', () => {
    it('should look the group up by name then DELETE api/v2/authorizations/groups/{id}', async () => {
      const group = makeSonarqubeGroup({ name: '/proj/console/admin' })
      server.use(
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('q')).toBe(group.name)
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [group] })
        }),
        http.delete(`${sonarUrl}/api/v2/authorizations/groups/${group.id}`, ({ request }) => {
          expect(request.headers.get('authorization')).toBe(sonarAuthHeader)
          return HttpResponse.json(null, { status: 204 })
        }),
      )
      await expect(service.deleteAuthorizationsGroup({ name: group.name })).resolves.toBeUndefined()
    })

    it('should skip the DELETE when the group is absent', async () => {
      server.use(
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging(), groups: [] })),
      )
      await expect(service.deleteAuthorizationsGroup({ name: '/gone/console/admin' })).resolves.toBeUndefined()
    })

    it('should skip the DELETE when the search only returns a group whose name contains the requested one', async () => {
      server.use(
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ name: '/proj/console/admin-extra' })] })),
      )
      await expect(service.deleteAuthorizationsGroup({ name: '/proj/console/admin' })).resolves.toBeUndefined()
    })

    it('should propagate a failed DELETE', async () => {
      const group = makeSonarqubeGroup()
      server.use(
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [group] })),
        http.delete(`${sonarUrl}/api/v2/authorizations/groups/${group.id}`, () => HttpResponse.json({}, { status: 500 })),
      )
      await expect(service.deleteAuthorizationsGroup({ name: group.name })).rejects.toThrow()
    })

    it('should tolerate a 404 when a concurrent cleanup deletes the group between the search and the DELETE', async () => {
      const group = makeSonarqubeGroup()
      server.use(
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [group] })),
        http.delete(`${sonarUrl}/api/v2/authorizations/groups/${group.id}`, () => HttpResponse.json({}, { status: 404 })),
      )
      await expect(service.deleteAuthorizationsGroup({ name: group.name })).resolves.toBeUndefined()
    })
  })

  describe('usersSearch', () => {
    it('should GET api/v2/users-management/users', async () => {
      const user = makeSonarqubeUser({ login: 'my-user' })
      server.use(
        http.get(`${sonarUrl}/api/v2/users-management/users`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('q')).toBe('my-user')
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [user] })
        }),
      )
      const result = await getAll(service.searchUsers({ q: 'my-user' }))
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(user)
    })
  })

  describe('usersCreate', () => {
    it('should POST api/v2/users-management/users with a JSON body', async () => {
      const user = {
        email: faker.internet.email(),
        login: faker.internet.username(),
        name: faker.internet.username(),
        password: faker.internet.password(),
      } satisfies CreateUserParams
      server.use(
        http.post(`${sonarUrl}/api/v2/users-management/users`, async ({ request }) => {
          expect(request.headers.get('content-type')).toBe('application/json')
          expect(await request.json()).toMatchObject({ login: user.login, email: user.email })
          return HttpResponse.json({}, { status: 201 })
        }),
      )
      await service.ensureUser(user)
    })

    it('should re-fetch the existing user on a create race instead of throwing', async () => {
      const login = faker.internet.username()
      const existing = makeSonarqubeUser({ login })
      let createCalls = 0
      server.use(
        http.post(`${sonarUrl}/api/v2/users-management/users`, () => {
          createCalls += 1
          return HttpResponse.json({ errors: [{ msg: `A user with login '${login}' already exists` }] }, { status: 409 })
        }),
        http.get(`${sonarUrl}/api/v2/users-management/users`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('q')).toBe(login)
          return HttpResponse.json({ users: [existing], paging: { pageIndex: 1, pageSize: 10, total: 1 } })
        }),
      )

      await expect(service.ensureUser({ email: `${login}@example.com`, login, name: login, password: faker.internet.password() })).resolves.toMatchObject({ login })

      expect(createCalls).toBe(1)
    })

    it('should rethrow when the create fails for a non-collision reason', async () => {
      const login = faker.internet.username()
      server.use(
        http.post(`${sonarUrl}/api/v2/users-management/users`, () => HttpResponse.json({ errors: [{ msg: 'forbidden' }] }, { status: 403 })),
      )

      await expect(service.ensureUser({ email: `${login}@example.com`, login, name: login, password: faker.internet.password() })).rejects.toThrow()
    })
  })

  describe('usersUpdate', () => {
    it('should PATCH api/v2/users-management/users/{id} as a JSON merge patch (attributes only)', async () => {
      const user = makeSonarqubeUser({ login: 'patched-user' })
      server.use(
        http.patch(`${sonarUrl}/api/v2/users-management/users/${user.id}`, async ({ request }) => {
          expect(request.headers.get('content-type')).toBe('application/merge-patch+json')
          expect(await request.json()).toMatchObject({ email: `${user.login}@example.com` })
          return HttpResponse.json(user)
        }),
      )
      await expect(service.updateUser(user.id, { email: `${user.login}@example.com` })).resolves.not.toThrow()
    })

    it('should POST api/users/change_password for the password (no v2 route)', async () => {
      const login = faker.internet.username()
      server.use(
        http.post(`${sonarUrl}/api/users/change_password`, async ({ request }) => {
          const url = new URL(request.url)
          expect(url.searchParams.get('login')).toBe(login)
          expect(url.searchParams.get('password')).toBe('new-password')
          return HttpResponse.json(null, { status: 204 })
        }),
      )
      await expect(service.updateUserPassword(login, 'new-password')).resolves.not.toThrow()
    })
  })

  describe('usersDeactivate', () => {
    it('should DELETE api/v2/users-management/users/{id} with anonymize as a query flag', async () => {
      const user = makeSonarqubeUser()
      server.use(
        http.delete(`${sonarUrl}/api/v2/users-management/users/${user.id}`, async ({ request }) => {
          expect(new URL(request.url).searchParams.get('anonymize')).toBe('true')
          return HttpResponse.json(null, { status: 204 })
        }),
      )
      await service.deactivateUser(user.id, { anonymize: true } satisfies DeactivateUserParams)
    })
  })

  describe('userTokensRevoke / userTokensGenerate', () => {
    it('should POST user_tokens/revoke', async () => {
      const token = makeSonarqubeGeneratedToken()
      const revoke = {
        login: token.login,
        name: token.name,
      } satisfies RevokeUserTokenParams
      server.use(
        http.post(`${sonarUrl}/api/user_tokens/revoke`, () => HttpResponse.json({})),
      )
      await expect(service.revokeUserToken(revoke)).resolves.not.toThrow()
    })

    it('should POST user_tokens/generate and return the token', async () => {
      const generated = makeSonarqubeGeneratedToken()
      server.use(
        http.post(`${sonarUrl}/api/user_tokens/generate`, () => HttpResponse.json(generated)),
      )
      const result = await service.generateUserToken({ login: generated.login, name: generated.name })
      expect(result.token).toBe(generated.token)
    })
  })

  describe('projectsSearch', () => {
    it('should GET projects/search', async () => {
      const project = makeSonarqubeProject()
      server.use(
        http.get(`${sonarUrl}/api/projects/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), components: [project] })),
      )
      const result = await getAll(service.searchProject({ q: project.name }))
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(project)
    })
  })

  describe('projectsDelete', () => {
    it('should POST projects/delete with project key as query param', async () => {
      const project = makeSonarqubeProject()
      server.use(
        http.post(`${sonarUrl}/api/projects/delete`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('project')).toBe(project.key)
          return HttpResponse.json({})
        }),
      )
      await service.deleteProject({ project: project.key })
    })

    it('should tolerate a 404 when the project is already absent', async () => {
      const project = makeSonarqubeProject()
      server.use(
        http.post(`${sonarUrl}/api/projects/delete`, () => HttpResponse.json({}, { status: 404 })),
      )
      await expect(service.deleteProject({ project: project.key })).resolves.toBeUndefined()
    })

    it('should propagate non-404 errors', async () => {
      const project = makeSonarqubeProject()
      server.use(
        http.post(`${sonarUrl}/api/projects/delete`, () => HttpResponse.json({}, { status: 500 })),
      )
      await expect(service.deleteProject({ project: project.key })).rejects.toThrow()
    })
  })

  describe('projectsCreate', () => {
    it('should POST projects/create with all params as query string', async () => {
      const params = {
        project: 'proj-repo-910b',
        visibility: 'private',
        name: 'proj-repo',
        mainbranch: 'main',
      } satisfies CreateProjectParams
      server.use(
        http.post(`${sonarUrl}/api/projects/create`, ({ request }) => {
          const query = new URL(request.url).searchParams
          expect(query.get('project')).toBe(params.project)
          expect(query.get('name')).toBe(params.name)
          expect(query.get('mainbranch')).toBe(params.mainbranch)
          expect(request.headers.get('authorization')).toBe(sonarAuthHeader)
          return HttpResponse.json({ project: makeSonarqubeProject({ key: params.project }) })
        }),
      )
      await expect(service.ensureProject(params)).resolves.not.toThrow()
    })

    it('should resolve on a create race when the project already exists (400 similar key)', async () => {
      const key = 'persistence-toto-910b'
      let createCalls = 0
      server.use(
        http.post(`${sonarUrl}/api/projects/create`, () => {
          createCalls += 1
          return HttpResponse.json({ errors: [{ msg: `Could not create Project with key: "${key}". A similar key already exists: "${key}"` }] }, { status: 400 })
        }),
        http.get(`${sonarUrl}/api/projects/search`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('q')).toBe(key)
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), components: [makeSonarqubeProject({ key })] })
        }),
      )

      await expect(service.ensureProject({ project: key, visibility: 'private', name: key, mainbranch: 'main' })).resolves.not.toThrow()
      expect(createCalls).toBe(1)
    })

    it('should rethrow when the project create fails for a non-collision reason', async () => {
      server.use(
        http.post(`${sonarUrl}/api/projects/create`, () => HttpResponse.json({ errors: [{ msg: 'forbidden' }] }, { status: 403 })),
      )
      await expect(service.ensureProject({ project: 'proj-repo-910b', visibility: 'private', name: 'proj-repo', mainbranch: 'main' })).rejects.toThrow()
    })
  })

  describe('ensure collisions', () => {
    it('should resolve ensureAuthorizationsGroups on a create race when the group already exists', async () => {
      const name = faker.internet.username()
      const existing = makeSonarqubeGroup({ name })
      let createCalls = 0
      server.use(
        http.post(`${sonarUrl}/api/v2/authorizations/groups`, () => {
          createCalls += 1
          return HttpResponse.json({ errors: [{ msg: `Group '${name}' already exists` }] }, { status: 409 })
        }),
        http.get(`${sonarUrl}/api/v2/authorizations/groups`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [existing] })),
      )

      await service.ensureAuthorizationsGroups({ name } satisfies CreateAuthorizationsGroupsParams)
      expect(createCalls).toBe(1)
    })

    it('should resolve ensurePermissionTemplate on a create race when the template already exists', async () => {
      const name = 'Forge Default'
      let createCalls = 0
      server.use(
        http.post(`${sonarUrl}/api/permissions/create_template`, () => {
          createCalls += 1
          return HttpResponse.json({ errors: [{ msg: `Permission template '${name}' already exists` }] }, { status: 400 })
        }),
        http.get(`${sonarUrl}/api/permissions/search_templates`, () =>
          HttpResponse.json({ permissionTemplates: [{ id: '1', name }] })),
      )

      await service.ensurePermissionTemplate({ name } satisfies CreatePermissionTemplateParams)
      expect(createCalls).toBe(1)
    })
  })

  describe('permissionsAddGroup', () => {
    it('should POST permissions/add_group with global params', async () => {
      const group = {
        groupName: '/admin',
        permission: 'admin',
      } satisfies AddPermissionGroupParams
      server.use(
        http.post(`${sonarUrl}/api/permissions/add_group`, ({ request }) => {
          const params = new URL(request.url).searchParams
          expect(params.get('groupName')).toBe(group.groupName)
          expect(params.get('permission')).toBe(group.permission)
          expect(params.has('projectKey')).toBe(false)
          return HttpResponse.json({})
        }),
      )
      await service.addPermissionGroup(group)
    })

    it('should POST permissions/add_group with projectKey for project-scoped call', async () => {
      server.use(
        http.post(`${sonarUrl}/api/permissions/add_group`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('projectKey')).toBe('proj-key')
          return HttpResponse.json({})
        }),
      )
      await service.addPermissionGroup({ groupName: '/proj', permission: 'scan', projectKey: 'proj-key' })
    })
  })

  describe('projectPermissionsSearch', () => {
    it('should GET permissions/groups with projectKey and v1 pagination params', async () => {
      const group = { name: '/proj/console/admin', permissions: ['admin', 'scan'] }
      server.use(
        http.get(`${sonarUrl}/api/permissions/groups`, ({ request }) => {
          const params = new URL(request.url).searchParams
          expect(params.get('projectKey')).toBe('proj-key')
          expect(params.get('p')).toBe('1')
          expect(params.get('ps')).toBe(String(SONARQUBE_PAGE_SIZE))
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [group] })
        }),
      )
      const result = await getAll(service.searchProjectPermissionGroups({ projectKey: 'proj-key' }))
      expect(result).toEqual([group])
    })

    it('should GET permissions/users with projectKey and v1 pagination params', async () => {
      const user = { login: 'proj-slug', permissions: ['scan', 'user'] }
      server.use(
        http.get(`${sonarUrl}/api/permissions/users`, ({ request }) => {
          const params = new URL(request.url).searchParams
          expect(params.get('projectKey')).toBe('proj-key')
          expect(params.get('p')).toBe('1')
          expect(params.get('ps')).toBe(String(SONARQUBE_PAGE_SIZE))
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [user] })
        }),
      )
      const result = await getAll(service.searchProjectPermissionUsers({ projectKey: 'proj-key' }))
      expect(result).toEqual([user])
    })
  })
})
