import type { ConfigType } from '@nestjs/config'
import type { DeepMockProxy } from 'vitest-mock-extended'
import type { AddPermissionGroupParams, CreatePermissionTemplateParams, CreateProjectParams, CreateUserGroupParams, CreateUserParams, DeactivateUserParams, RevokeUserTokenParams } from './sonarqube-client.service'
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
    it('should GET user_groups/search with auth', async () => {
      const group = makeSonarqubeGroup({ name: 'my-group' })
      server.use(
        http.get(`${sonarUrl}/api/user_groups/search`, ({ request }) => {
          expect(request.headers.get('authorization')).toBe(sonarAuthHeader)
          expect(new URL(request.url).searchParams.get('q')).toBe('my-group')
          return HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [group] })
        }),
      )
      const result = await service.searchUserGroup({ q: 'my-group' })
      expect(result.groups).toEqual([group])
    })
  })

  describe('userGroupsCreate', () => {
    it('should POST user_groups/create', async () => {
      server.use(
        http.post(`${sonarUrl}/api/user_groups/create`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('name')).toBe('new-group')
          return HttpResponse.json({})
        }),
      )
      await expect(service.ensureUserGroup({ name: 'new-group' })).resolves.not.toThrow()
    })
  })

  describe('usersSearch', () => {
    it('should GET users/search', async () => {
      const user = makeSonarqubeUser({ login: 'my-user' })
      server.use(
        http.get(`${sonarUrl}/api/users/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [user] })),
      )
      const result = await getAll(service.searchUsers({ q: 'my-user' }))
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(user)
    })

    it('should accept a page where a user has no email', async () => {
      const user = makeSonarqubeUser({ login: 'my-emailless-user', email: undefined })
      server.use(
        http.get(`${sonarUrl}/api/users/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [user] })),
      )
      const result = await getAll(service.searchUsers({ q: 'my-emailless-user' }))
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(user)
    })

    it('should accept a page where a user omits groups and external identity fields', async () => {
      const user = makeSonarqubeUser({ login: 'my-slim-user', groups: undefined, externalIdentity: undefined, externalProvider: undefined })
      server.use(
        http.get(`${sonarUrl}/api/users/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [user] })),
      )
      const result = await getAll(service.searchUsers({ q: 'my-slim-user' }))
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(user)
    })

    it('should accept a page where a user carries only its login', async () => {
      const user = { login: 'my-login-only-user' }
      server.use(
        http.get(`${sonarUrl}/api/users/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [user] })),
      )
      const result = await getAll(service.searchUsers({ q: user.login }))
      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(user)
    })

    it('should reject a page where a user has no login', async () => {
      server.use(
        http.get(`${sonarUrl}/api/users/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), users: [{ name: 'Anonymous' }] })),
      )
      await expect(getAll(service.searchUsers({ q: 'loginless' }))).rejects.toMatchObject({ name: 'SonarqubeError', kind: 'ParseError' })
    })
  })

  describe('usersCreate', () => {
    it('should POST users/create with all params as query string', async () => {
      const user = {
        email: faker.internet.email(),
        local: 'true',
        login: faker.internet.username(),
        name: faker.internet.username(),
        password: faker.internet.password(),
      } satisfies CreateUserParams
      server.use(
        http.post(`${sonarUrl}/api/users/create`, ({ request }) => {
          const params = new URL(request.url).searchParams
          expect(params.get('login')).toBe(user.login)
          expect(params.get('email')).toBe(user.email)
          expect(params.get('local')).toBe(user.local)
          return HttpResponse.json({})
        }),
      )
      await service.ensureUser(user)
    })

    it('should re-fetch the existing user on a create race instead of throwing', async () => {
      const login = faker.internet.username()
      const existing = makeSonarqubeUser({ login })
      let createCalls = 0
      server.use(
        http.post(`${sonarUrl}/api/users/create`, () => {
          createCalls += 1
          return HttpResponse.json({ errors: [{ msg: `User '${login}' already exists` }] }, { status: 400 })
        }),
        http.get(`${sonarUrl}/api/users/search`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('q')).toBe(login)
          return HttpResponse.json({ users: [existing], paging: { pageIndex: 1, pageSize: 10, total: 1 } })
        }),
      )

      await expect(service.ensureUser({ email: `${login}@example.com`, local: 'true', login, name: login, password: faker.internet.password() })).resolves.toMatchObject({ login })

      expect(createCalls).toBe(1)
    })

    it('should rethrow when the create fails for a non-collision reason', async () => {
      const login = faker.internet.username()
      server.use(
        http.post(`${sonarUrl}/api/users/create`, () => HttpResponse.json({ errors: [{ msg: 'forbidden' }] }, { status: 403 })),
      )

      await expect(service.ensureUser({ email: `${login}@example.com`, local: 'true', login, name: login, password: faker.internet.password() })).rejects.toThrow()
    })
  })

  describe('usersDeactivate', () => {
    it('should POST users/deactivate with anonymize param', async () => {
      const user = {
        login: faker.internet.username(),
        anonymize: true,
      } satisfies DeactivateUserParams
      server.use(
        http.post(`${sonarUrl}/api/users/deactivate`, ({ request }) => {
          const params = new URL(request.url).searchParams
          expect(params.get('login')).toBe(user.login)
          expect(params.get('anonymize')).toBe(String(user.anonymize))
          return HttpResponse.json({})
        }),
      )
      await service.deactivateUser(user)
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

    it('should consume a non-empty success body in send()', async () => {
      const key = 'body-consumed-910b'
      let seen: Response | undefined
      const originalFetch = globalThis.fetch
      vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
        const response = await originalFetch(...args)
        seen = response
        return response
      })
      server.use(
        http.post(`${sonarUrl}/api/projects/create`, () => HttpResponse.json({ project: makeSonarqubeProject({ key }) })),
        http.get(`${sonarUrl}/api/projects/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), components: [makeSonarqubeProject({ key })] })),
      )

      await expect(service.ensureProject({ project: key, visibility: 'private', name: key, mainbranch: 'main' })).resolves.not.toThrow()
      expect(seen).toBeDefined()
      expect(seen?.bodyUsed).toBe(true)
      vi.unstubAllGlobals()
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
    it('should resolve ensureUserGroup on a create race when the group already exists', async () => {
      const name = faker.internet.username()
      const existing = makeSonarqubeGroup({ name })
      let createCalls = 0
      server.use(
        http.post(`${sonarUrl}/api/user_groups/create`, () => {
          createCalls += 1
          return HttpResponse.json({ errors: [{ msg: `Group '${name}' already exists` }] }, { status: 400 })
        }),
        http.get(`${sonarUrl}/api/user_groups/search`, () =>
          HttpResponse.json({ paging: makeSonarqubePaging({ total: 1 }), groups: [existing] })),
      )

      await service.ensureUserGroup({ name } satisfies CreateUserGroupParams)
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
})
