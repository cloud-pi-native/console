import type { ConfigType } from '@nestjs/config'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { HttpStatus } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { sonarqubeConfigFactory } from '../../../config/sonarqube.config'
import { generateProjectKey } from '../../../utils/crypto.utils'
import { GitlabClientService } from '../gitlab/gitlab-client.service'
import { VaultClientService } from '../vault/vault-client.service'
import { makeVaultSecret } from '../vault/vault-testing.utils'
import { SonarqubeClientService } from './sonarqube-client.service'
import { SonarqubeDatastoreService } from './sonarqube-datastore.service'
import { SonarqubeError } from './sonarqube-http-client.service'
import {
  makeEmptyGroupsResponse,
  makeEmptyProjectsResponse,
  makeEmptyUsersResponse,
  makeProjectWithDetails,
  makeSonarqubeGroup,
  makeSonarqubePaging,
  makeSonarqubeUser,
  makeUserToken,
} from './sonarqube-testing.utils'
import { PLUGIN_NAME, SONARQUBE_PROJECT_QUALIFIER_PROJECT } from './sonarqube.constants'
import { SonarqubeService } from './sonarqube.service'

describe('sonarqubeService', () => {
  let service: SonarqubeService
  let client: DeepMockProxy<SonarqubeClientService>
  let datastore: DeepMockProxy<SonarqubeDatastoreService>
  let vault: DeepMockProxy<VaultClientService>
  let config: DeepMockProxy<ConfigType<typeof sonarqubeConfigFactory>>
  let gitlab: DeepMockProxy<GitlabClientService>

  beforeEach(async () => {
    client = mockDeep<SonarqubeClientService>({
      searchAuthorizationsGroups: vi.fn().mockResolvedValue(makeEmptyGroupsResponse()),
      ensureAuthorizationsGroups: vi.fn().mockResolvedValue(undefined),
      ensurePermissionTemplate: vi.fn().mockResolvedValue(undefined),
      searchPermissionTemplates: vi.fn().mockResolvedValue({ permissionTemplates: [] }),
      setPermissionDefaultTemplate: vi.fn().mockResolvedValue(undefined),
      addPermissionGroupToTemplate: vi.fn().mockResolvedValue(undefined),
      addPermissionGroup: vi.fn().mockResolvedValue(undefined),
      addPermissionUser: vi.fn().mockResolvedValue(undefined),
      searchUsers: vi.fn().mockImplementation(async function* () { yield* makeEmptyUsersResponse().users }),
      ensureUser: vi.fn().mockResolvedValue(undefined),
      updateUser: vi.fn().mockResolvedValue(undefined),
      updateUserPassword: vi.fn().mockResolvedValue(undefined),
      deactivateUser: vi.fn().mockResolvedValue(undefined),
      revokeUserToken: vi.fn().mockResolvedValue(undefined),
      searchProject: vi.fn().mockImplementation(async function* () { yield* makeEmptyProjectsResponse().components }),
      ensureProject: vi.fn().mockResolvedValue(undefined),
      deleteProject: vi.fn().mockResolvedValue(undefined),
      deleteAuthorizationsGroupById: vi.fn().mockResolvedValue(undefined),
    })
    datastore = mockDeep<SonarqubeDatastoreService>({
      getAdminPluginConfig: vi.fn().mockResolvedValue(null),
    })
    vault = mockDeep<VaultClientService>({
      readSonarqubeUser: vi.fn().mockResolvedValue(null),
      writeSonarqubeUser: vi.fn().mockResolvedValue(undefined),
      deleteSonarqubeUser: vi.fn().mockResolvedValue(undefined),
    })
    config = mockDeep<ConfigType<typeof sonarqubeConfigFactory>>({
    })
    gitlab = mockDeep<GitlabClientService>({
      ensureGitlabGroupVariable: vi.fn().mockResolvedValue(undefined),
      ensureGitlabRepoVariable: vi.fn().mockResolvedValue(undefined),
      ensureProjectGroup: vi.fn().mockResolvedValue({ id: 42, full_path: 'root', name: 'root' }),
      ensureProjectGroupRepo: vi.fn().mockResolvedValue({ id: 99 }),
    })

    const moduleRef = await Test.createTestingModule({
      providers: [
        SonarqubeService,
        { provide: SonarqubeClientService, useValue: client },
        { provide: SonarqubeDatastoreService, useValue: datastore },
        { provide: VaultClientService, useValue: vault },
        { provide: GitlabClientService, useValue: gitlab },
        { provide: sonarqubeConfigFactory.KEY, useValue: config },
      ],
    }).compile()

    service = moduleRef.get(SonarqubeService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('init', () => {
    it('should set up the permission template', async () => {
      await service.init()
      expect(client.ensurePermissionTemplate).toHaveBeenCalledWith({ name: 'Forge Default' })
      expect(client.setPermissionDefaultTemplate).toHaveBeenCalledWith({ templateName: 'Forge Default' })
    })

    it('should not recreate the permission template when it already exists', async () => {
      client.searchPermissionTemplates.mockResolvedValue({
        permissionTemplates: [{ id: '1', name: 'Forge Default' }],
      })
      await service.init()
      expect(client.ensurePermissionTemplate).not.toHaveBeenCalled()
      expect(client.setPermissionDefaultTemplate).toHaveBeenCalledWith({ templateName: 'Forge Default' })
    })

    it('should create /console/admin group with global permissions when it does not exist', async () => {
      await service.init()
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: '/console/admin' }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: '/console/admin' }))
    })

    it('should create /console/readonly and /console/security platform groups', async () => {
      await service.init()
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: '/console/readonly' }))
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: '/console/security' }))
    })

    it('should not create groups that already exist', async () => {
      client.searchAuthorizationsGroups.mockResolvedValue({
        paging: makeSonarqubePaging({ total: 1 }),
        groups: [{ id: '1', name: '/console/admin', description: '', membersCount: 1, default: false }],
      })
      await service.init()
      expect(client.ensureAuthorizationsGroups).not.toHaveBeenCalledWith(expect.objectContaining({ name: '/console/admin' }))
    })

    it('should use custom group paths from admin plugin config', async () => {
      datastore.getAdminPluginConfig.mockImplementation((_plugin, key) => {
        if (key === 'adminGroupPath') return Promise.resolve('/custom/admin')
        return Promise.resolve(null)
      })
      await service.init()
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: '/custom/admin' }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: '/custom/admin' }))
    })
  })

  describe('handleUpsert', () => {
    it('should create the 5 project role groups in SonarQube', async () => {
      const project = makeProjectWithDetails()
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: `/${project.slug}/console/admin` }))
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: `/${project.slug}/console/devops` }))
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: `/${project.slug}/console/developer` }))
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: `/${project.slug}/console/security` }))
      expect(client.ensureAuthorizationsGroups).toHaveBeenCalledWith(expect.objectContaining({ name: `/${project.slug}/console/readonly` }))
    })

    it('should create a new user and write vault credentials', async () => {
      const project = makeProjectWithDetails()
      const userToken = makeUserToken({ login: project.slug })
      client.generateUserToken.mockResolvedValue(userToken)

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ login: project.slug }))
      expect(client.generateUserToken).toHaveBeenCalledWith(expect.objectContaining({ login: project.slug }))
      expect(vault.writeSonarqubeUser).toHaveBeenCalledWith(project.slug, expect.objectContaining({ SONAR_USERNAME: project.slug, SONAR_TOKEN: userToken.token }))
    })

    it('should apply the generated password to the adopted account on users/create collision before storing the secret', async () => {
      const project = makeProjectWithDetails({ slug: 'collided', repositories: [] })
      const userToken = makeUserToken({ login: project.slug })
      client.generateUserToken.mockResolvedValue(userToken)
      const adoptedUser = makeSonarqubeUser({ login: 'collided' })
      client.ensureUser.mockResolvedValue(adoptedUser)
      const getRandomValues = vi.spyOn(Crypto.prototype, 'getRandomValues').mockImplementation((array: ArrayBufferView) => {
        const isUint32Array = (value: ArrayBufferView): value is Uint32Array => value instanceof Uint32Array
        if (isUint32Array(array)) array.fill(0)
        return array
      })
      const password = 'a'.repeat(30)

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })
      getRandomValues.mockRestore()

      expect(client.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ login: 'collided', password }))
      expect(client.updateUserPassword).toHaveBeenCalledWith(adoptedUser.login, password)
      expect(client.updateUser).not.toHaveBeenCalled()
      expect(vault.writeSonarqubeUser).toHaveBeenCalledWith('collided', expect.objectContaining({
        SONAR_USERNAME: 'collided',
        SONAR_PASSWORD: password,
        SONAR_TOKEN: userToken.token,
      }))
    })

    it('should not call updateUser when users/create succeeds without collision', async () => {
      const project = makeProjectWithDetails({ slug: 'fresh', repositories: [] })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ login: 'fresh' }))
      expect(client.updateUser).not.toHaveBeenCalled()
      expect(client.updateUserPassword).not.toHaveBeenCalled()
      expect(vault.writeSonarqubeUser).toHaveBeenCalledWith('fresh', expect.objectContaining({ SONAR_USERNAME: 'fresh', SONAR_TOKEN: expect.any(String) }))
    })

    it('should set role-based permissions on new repositories', async () => {
      const project = makeProjectWithDetails({ repositories: [{ internalRepoName: 'repo' }] })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureProject).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'private', name: `${project.slug}-repo` }))
      expect(client.addPermissionUser).toHaveBeenCalledWith(expect.objectContaining({ login: project.slug }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/admin` }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/devops` }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/developer` }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: '/console/readonly' }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: '/console/security' }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/developer`, permission: 'issueadmin' }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/admin`, permission: 'scan' }))
    })

    it('should provision GitLab CI variables for each repository and the shared group token', async () => {
      const project = makeProjectWithDetails({ repositories: [{ internalRepoName: 'repo' }] })
      const groupId = 42
      const repoId = 99
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      vault.readSonarqubeUser.mockResolvedValue(makeVaultSecret({ data: { SONAR_USERNAME: project.slug, SONAR_PASSWORD: 'pw', SONAR_TOKEN: 'tok' } }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      const key = generateProjectKey(project.slug, 'repo')
      expect(gitlab.ensureGitlabRepoVariable).toHaveBeenCalledWith(repoId, 'PROJECT_KEY', key, expect.objectContaining({ masked: false, variableType: 'env_var', environmentScope: '*' }))
      expect(gitlab.ensureGitlabRepoVariable).toHaveBeenCalledWith(repoId, 'PROJECT_NAME', `${project.slug}-repo`, expect.objectContaining({ masked: false, variableType: 'env_var', environmentScope: '*' }))
      expect(gitlab.ensureGitlabRepoVariable).toHaveBeenCalledWith(repoId, 'SONAR_PROJECT_PROPERTIES', expect.stringContaining(`sonar.projectKey=${key}`), expect.objectContaining({ masked: false, variableType: 'file', environmentScope: '*' }))
      expect(gitlab.ensureGitlabGroupVariable).toHaveBeenCalledWith(groupId, 'SONAR_TOKEN', 'tok', expect.objectContaining({ masked: true, variableType: 'env_var' }))
    })

    it('should not recreate user or write vault when both user and secret exist', async () => {
      const project = makeProjectWithDetails({ slug: 'existing', repositories: [] })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      client.searchUsers.mockImplementation(async function* () { yield makeSonarqubeUser({ login: project.slug }) })
      vault.readSonarqubeUser.mockResolvedValue(makeVaultSecret({ data: { SONAR_USERNAME: project.slug, SONAR_PASSWORD: 'pw', SONAR_TOKEN: 'tok' } }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureUser).not.toHaveBeenCalled()
      expect(client.generateUserToken).not.toHaveBeenCalled()
      expect(vault.writeSonarqubeUser).not.toHaveBeenCalled()
    })

    it('should regenerate password and rotate token when user exists but vault secret is missing', async () => {
      const project = makeProjectWithDetails({ repositories: [] })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      const existingUser = makeSonarqubeUser({ login: project.slug })
      client.searchUsers.mockImplementation(async function* () { yield existingUser })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureUser).not.toHaveBeenCalled()
      expect(client.updateUserPassword).toHaveBeenCalledWith(existingUser.login, expect.any(String))
      expect(client.updateUser).toHaveBeenCalledWith(existingUser.id, { email: `${project.slug}@cloud-pi-native.fr` })
      expect(client.generateUserToken).toHaveBeenCalledWith(expect.objectContaining({ login: project.slug }))
      expect(vault.writeSonarqubeUser).toHaveBeenCalledWith(project.slug, expect.objectContaining({ SONAR_USERNAME: project.slug, SONAR_PASSWORD: expect.any(String), SONAR_TOKEN: expect.any(String) }))
    })

    it('should reconcile the email of an existing robot account stamped with the owner real email (#2510 mitigation)', async () => {
      const project = makeProjectWithDetails({ slug: 'with-owner', owner: { email: 'owner@example.com' } as any })
      vault.readSonarqubeUser.mockResolvedValue(makeVaultSecret({ data: { SONAR_USERNAME: 'with-owner', SONAR_PASSWORD: 'old', SONAR_TOKEN: 'old' } }))
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      const staleUser = makeSonarqubeUser({ login: 'with-owner', email: 'owner@example.com' })
      client.searchUsers.mockImplementation(async function* () {
        yield staleUser
      })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureUser).not.toHaveBeenCalled()
      expect(client.updateUser).toHaveBeenCalledWith(staleUser.id, { email: 'with-owner@cloud-pi-native.fr' })
      expect(client.updateUserPassword).not.toHaveBeenCalled()
    })

    it('should not call updateUser when an existing robot account already has the cloud-pi-native.fr email', async () => {
      const project = makeProjectWithDetails({ slug: 'clean' })
      vault.readSonarqubeUser.mockResolvedValue(makeVaultSecret({ data: { SONAR_USERNAME: 'clean', SONAR_PASSWORD: 'old', SONAR_TOKEN: 'old' } }))
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      client.searchUsers.mockImplementation(async function* () {
        yield makeSonarqubeUser({ login: 'clean', email: 'clean@cloud-pi-native.fr' })
      })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.updateUser).not.toHaveBeenCalled()
      expect(client.updateUserPassword).not.toHaveBeenCalled()
    })

    it('should update both email and password when an existing robot account has a stale email and the vault secret is missing', async () => {
      const project = makeProjectWithDetails({ slug: 'stale', owner: { email: 'owner@example.com' } as any })
      vault.readSonarqubeUser.mockResolvedValue(null)
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      const staleUser = makeSonarqubeUser({ login: 'stale', email: 'owner@example.com' })
      client.searchUsers.mockImplementation(async function* () {
        yield staleUser
      })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureUser).not.toHaveBeenCalled()
      expect(client.updateUser).toHaveBeenCalledWith(staleUser.id, { email: 'stale@cloud-pi-native.fr' })
      expect(client.updateUserPassword).toHaveBeenCalledWith(staleUser.login, expect.any(String))
      expect(vault.writeSonarqubeUser).toHaveBeenCalledWith('stale', expect.objectContaining({ SONAR_USERNAME: 'stale', SONAR_PASSWORD: expect.any(String), SONAR_TOKEN: expect.any(String) }))
    })

    it('should delete sonarqube projects for removed repositories', async () => {
      const project = makeProjectWithDetails({ repositories: [{ internalRepoName: 'kept' }] })
      const keptKey = generateProjectKey(project.slug, 'kept')
      const removedKey = generateProjectKey(project.slug, 'removed')
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      client.searchProject.mockImplementation(async function* () {
        yield { key: keptKey, name: '', qualifier: SONARQUBE_PROJECT_QUALIFIER_PROJECT, visibility: 'private' }
        yield { key: removedKey, name: '', qualifier: SONARQUBE_PROJECT_QUALIFIER_PROJECT, visibility: 'private' }
      })
      client.searchUsers.mockImplementation(async function* () { yield makeSonarqubeUser({ login: project.slug }) })
      vault.readSonarqubeUser.mockResolvedValue(makeVaultSecret({ data: { SONAR_USERNAME: project.slug, SONAR_PASSWORD: 'pw', SONAR_TOKEN: 'tok' } }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.deleteProject).toHaveBeenCalledWith({ project: removedKey })
      expect(client.deleteProject).not.toHaveBeenCalledWith({ project: keptKey })
    })

    it('should not delete sonarqube projects whose key was not generated by the console', async () => {
      const project = makeProjectWithDetails({ slug: 'my', repositories: [] })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      client.searchProject.mockImplementation(async function* () {
        // manually created project, hash suffix does not match generateProjectKey
        yield { key: 'my-manual-project', name: '', qualifier: SONARQUBE_PROJECT_QUALIFIER_PROJECT, visibility: 'private' }
        // belongs to project "my-app" (repo "x"), not to project "my"
        yield { key: generateProjectKey('my-app', 'x'), name: '', qualifier: SONARQUBE_PROJECT_QUALIFIER_PROJECT, visibility: 'private' }
      })
      client.searchUsers.mockImplementation(async function* () { yield makeSonarqubeUser({ login: project.slug }) })
      vault.readSonarqubeUser.mockResolvedValue(makeVaultSecret({ data: { SONAR_USERNAME: project.slug, SONAR_PASSWORD: 'pw', SONAR_TOKEN: 'tok' } }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.deleteProject).not.toHaveBeenCalled()
    })

    it('should use comma-separated group path suffixes from project plugin config', async () => {
      const project = makeProjectWithDetails({
        repositories: [{ internalRepoName: 'repo' }],
        plugins: [{ pluginName: PLUGIN_NAME, key: 'projectAdminSuffix', value: '/console/admin,/console/owner' }],
      })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/admin` }))
      expect(client.addPermissionGroup).toHaveBeenCalledWith(expect.objectContaining({ groupName: `/${project.slug}/console/owner` }))
    })
  })

  describe('handleDelete', () => {
    it('should delete sonarqube projects, anonymize user and remove vault entry', async () => {
      const project = makeProjectWithDetails({ slug: 'doomed' })
      const doomedKey = generateProjectKey('doomed', 'repo')
      client.searchProject.mockImplementation(async function* () {
        yield { key: doomedKey, name: '', qualifier: SONARQUBE_PROJECT_QUALIFIER_PROJECT, visibility: 'private' }
      })
      const doomedUser = makeSonarqubeUser({ login: 'doomed' })
      client.searchUsers.mockImplementation(async function* () { yield doomedUser })

      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      expect(client.deleteProject).toHaveBeenCalledWith({ project: doomedKey })
      expect(client.deactivateUser).toHaveBeenCalledWith(doomedUser.id, { anonymize: true })
      expect(vault.deleteSonarqubeUser).toHaveBeenCalledWith('doomed')
    })

    it('should skip anonymization when the user does not exist', async () => {
      const project = makeProjectWithDetails({ slug: 'no-user' })

      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      expect(client.deactivateUser).not.toHaveBeenCalled()
      expect(vault.deleteSonarqubeUser).toHaveBeenCalledWith('no-user')
    })

    it('should delete one SonarQube group per project role group (#3114)', async () => {
      const project = makeProjectWithDetails({ slug: 'doomed' })

      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      expect(client.deleteAuthorizationsGroupById.mock.calls.map(([id]) => id)).toEqual([
        '/doomed/console/admin',
        '/doomed/console/devops',
        '/doomed/console/developer',
        '/doomed/console/security',
        '/doomed/console/readonly',
      ])
    })

    it('should never delete the platform groups, whatever the configured role suffixes (#3114)', async () => {
      const project = makeProjectWithDetails({
        slug: 'owned',
        plugins: [{ pluginName: PLUGIN_NAME, key: 'projectAdminSuffix', value: '/console/admin,/console/owner' }],
      })

      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      const deleted = client.deleteAuthorizationsGroupById.mock.calls.map(([id]) => id)
      expect(deleted).toEqual([
        '/owned/console/admin',
        '/owned/console/owner',
        '/owned/console/devops',
        '/owned/console/developer',
        '/owned/console/security',
        '/owned/console/readonly',
      ])
    })

    it('should delete a group shared by two configured roles only once (#3114)', async () => {
      const project = makeProjectWithDetails({
        slug: 'shared',
        plugins: [{ pluginName: PLUGIN_NAME, key: 'projectDevopsSuffix', value: '/console/admin' }],
      })

      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      const deleted = client.deleteAuthorizationsGroupById.mock.calls.map(([id]) => id)
      expect(deleted).toEqual([
        '/shared/console/admin',
        '/shared/console/developer',
        '/shared/console/security',
        '/shared/console/readonly',
      ])
    })

    it('should skip the DELETE when the group search comes back empty (#3114)', async () => {
      const project = makeProjectWithDetails({ slug: 'gone' })
      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      client.searchAuthorizationsGroups.mockResolvedValue(makeEmptyGroupsResponse())
      await service.handleDelete({ projectId: project.id })

      expect(client.searchAuthorizationsGroups).toHaveBeenCalled()
      expect(client.deleteAuthorizationsGroupById).not.toHaveBeenCalled()
    })

    it('should tolerate a 404 from a concurrent cleanup between search and DELETE (#3114)', async () => {
      const project = makeProjectWithDetails({ slug: 'raced' })
      client.deleteAuthorizationsGroupById.mockRejectedValue(
        new SonarqubeError('ClientError', 'not found', { status: HttpStatus.NOT_FOUND }),
      )

      client.searchAuthorizationsGroups.mockImplementation(async ({ q }) => ({ paging: makeSonarqubePaging({ total: 1 }), groups: [makeSonarqubeGroup({ id: q, name: q })] }))
      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleDelete({ projectId: project.id })).resolves.toBeDefined()
      expect(client.deleteAuthorizationsGroupById).toHaveBeenCalled()
    })

    it('should use a per-project cloud-pi-native.fr email (never the owner real email) when creating user', async () => {
      const project = makeProjectWithDetails({ slug: 'with-owner', owner: { email: 'owner@example.com' } as any })
      client.generateUserToken.mockResolvedValue(makeUserToken({ login: project.slug }))
      client.searchUsers.mockImplementation(async function* () {})

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      // Regression guard for #2510: using the owner's real email on a `local: true` robot account
      // makes the owner's SSO login collide ("already associated with another authentication
      // method"). The email must be derived from the slug, never from the owner identity.
      expect(client.ensureUser).toHaveBeenCalledWith(expect.objectContaining({
        login: project.slug,
        email: `${project.slug}@cloud-pi-native.fr`,
      }))
      expect(client.ensureUser).not.toHaveBeenCalledWith(expect.objectContaining({ email: project.owner.email }))
    })
  })

  describe('handleCron', () => {
    it('should reconcile all projects and run init', async () => {
      const projects = [
        makeProjectWithDetails({ repositories: [] }),
        makeProjectWithDetails({ repositories: [] }),
      ]
      datastore.getAllProjects.mockResolvedValue(projects)
      client.generateUserToken.mockImplementation(({ login }) => Promise.resolve(makeUserToken({ login })))

      await service.handleCron()

      expect(client.searchProject).toHaveBeenCalledTimes(2)
      expect(client.ensurePermissionTemplate).toHaveBeenCalledOnce()
    })
  })
})
