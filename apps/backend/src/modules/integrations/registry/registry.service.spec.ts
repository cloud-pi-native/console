import type { ConfigType } from '@nestjs/config'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { DEFAULT, DISABLED, ENABLED } from '@cpn-console/shared'
import { faker } from '@faker-js/faker'
import { HttpStatus } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { baseConfigFactory } from '../../../config/base.config'
import { harborConfigFactory } from '../../../config/harbor.config'
import { vaultConfigFactory } from '../../../config/vault.config'
import { VaultClientService } from '../vault/vault-client.service'
import { VaultError } from '../vault/vault-http-client.service'
import { makeVaultSecret } from '../vault/vault-testing.utils'
import { RegistryClientService } from './registry-client.service'
import { RegistryDatastoreService } from './registry-datastore.service'
import { RegistryPluginService } from './registry-plugin.service'
import { makeNoContent, makeOkResponse, makeProjectWithDetails } from './registry-testing.utils'
import {
  PLUGIN_NAME,
  REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT,
  REGISTRY_CONFIG_KEY_QUOTA_HARD_LIMIT,
  ROBOT_NAME_PROJECT,
  ROBOT_NAME_RO,
  ROBOT_NAME_RW,
} from './registry.constants'
import { RegistryService } from './registry.service'
import { generateRobotFullName, vaultRobotSecretSchema } from './registry.utils'

describe('registryService', () => {
  let service: RegistryService
  let client: DeepMockProxy<RegistryClientService>
  let registryPlugin: DeepMockProxy<RegistryPluginService>
  let datastore: DeepMockProxy<RegistryDatastoreService>
  let vault: DeepMockProxy<VaultClientService>
  let harborConfig: DeepMockProxy<ConfigType<typeof harborConfigFactory>>
  let baseConfig: DeepMockProxy<ConfigType<typeof baseConfigFactory>>
  let vaultConfig: DeepMockProxy<ConfigType<typeof vaultConfigFactory>>

  beforeEach(async () => {
    client = mockDeep<RegistryClientService>({
      ensureProject: vi.fn().mockResolvedValue({ project_id: 123, metadata: {} }),
      getProjectByName: vi.fn().mockResolvedValue(makeOkResponse({ project_id: 123, metadata: {} })),
      listQuotas: vi.fn().mockResolvedValue(makeOkResponse([{ ref: { id: 123 }, hard: { storage: -1 } }])),
      getRetentionId: vi.fn().mockResolvedValue(null),
      ensureRetention: vi.fn(),
      getGroupMembers: vi.fn().mockResolvedValue(makeOkResponse([])),
      getProjectRobots: vi.fn(async function* () {}),
      ensureGroupMember: vi.fn(),
      removeGroupMember: vi.fn().mockResolvedValue(makeNoContent()),
      deleteProjectByName: vi.fn().mockResolvedValue(makeNoContent()),
      getRepositories: vi.fn(async function* () {}),
      deleteRepository: vi.fn().mockResolvedValue(makeNoContent()),
    })
    registryPlugin = mockDeep<RegistryPluginService>({
      isProjectRobotEnabled: vi.fn().mockResolvedValue(undefined),
    })
    datastore = mockDeep<RegistryDatastoreService>({
      getAdminPluginConfig: vi.fn().mockResolvedValue(null),
    })
    vault = mockDeep<VaultClientService>({
      read: vi.fn().mockResolvedValue(makeVaultSecret({
        data: {
          HOST: 'harbor.example',
          DOCKER_CONFIG: '{}',
          USERNAME: 'robot$myproj+ro-robot',
          TOKEN: 'secret',
        },
      })),
      write: vi.fn().mockResolvedValue(undefined),
    })
    harborConfig = mockDeep<ConfigType<typeof harborConfigFactory>>({
      url: 'https://harbor.example',
      internalUrl: 'https://harbor.example',
      admin: 'admin',
      adminPassword: faker.internet.password(),
      ruleTemplate: 'latestPushedK',
      ruleCount: 10,
      retentionCron: '0 22 2 * * *',
      robotRotationThresholdDays: 90,
      robotExpirationRoDays: 90,
      robotExpirationRwDays: 90,
      robotExpirationProjectDays: -1,
    })
    baseConfig = mockDeep<ConfigType<typeof baseConfigFactory>>({
      projectsRootDir: 'forge',
    })
    vaultConfig = mockDeep<ConfigType<typeof vaultConfigFactory>>({})

    const module = await Test.createTestingModule({
      providers: [
        RegistryService,
        { provide: RegistryClientService, useValue: client },
        { provide: RegistryDatastoreService, useValue: datastore },
        { provide: RegistryPluginService, useValue: registryPlugin },
        { provide: VaultClientService, useValue: vault },
        { provide: harborConfigFactory.KEY, useValue: harborConfig },
        { provide: baseConfigFactory.KEY, useValue: baseConfig },
        { provide: vaultConfigFactory.KEY, useValue: vaultConfig },
      ],
    }).compile()

    service = module.get(RegistryService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('handleUpsert', () => {
    it('adds expected Harbor group memberships based on defaults', async () => {
      const project = makeProjectWithDetails()

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      const expected = [
        { groupName: `/${project.slug}`, roleId: 5 },
        { groupName: '/console/admin', roleId: 1 },
        { groupName: '/console/readonly', roleId: 3 },
        { groupName: '/console/security', roleId: 3 },
        { groupName: `/${project.slug}/console/readonly`, roleId: 3 },
        { groupName: `/${project.slug}/console/security`, roleId: 3 },
        { groupName: `/${project.slug}/console/developer`, roleId: 3 },
        { groupName: `/${project.slug}/console/devops`, roleId: 3 },
        { groupName: `/${project.slug}/console/admin`, roleId: 2 },
      ]

      expect(client.ensureGroupMember).toHaveBeenCalledTimes(expected.length)
      for (const e of expected) {
        expect(client.ensureGroupMember).toHaveBeenCalledWith(project.slug, {
          role_id: e.roleId,
          member_group: {
            group_name: e.groupName,
            group_type: 3,
          },
        })
      }
    })

    it('reconciles an existing group membership when role differs', async () => {
      const project = makeProjectWithDetails()
      client.getGroupMembers.mockResolvedValueOnce(makeOkResponse([
        { id: 10, entity_name: `/${project.slug}/console/admin`, entity_type: 'g', role_id: 3 },
      ]))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.removeGroupMember).toHaveBeenCalledWith(project.slug, 10)
      expect(client.ensureGroupMember).toHaveBeenCalledWith(project.slug, {
        role_id: 2,
        member_group: {
          group_name: `/${project.slug}/console/admin`,
          group_type: 3,
        },
      })
    })

    it('returns a KO result when project admin membership creation fails', async () => {
      const project = makeProjectWithDetails()
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+${ROBOT_NAME_RO}`, duration: 90 }
        yield { id: 12, name: `robot$${project.slug}+${ROBOT_NAME_RW}`, duration: 90 }
      })
      client.ensureGroupMember.mockImplementation(async (_projectName, body) => {
        if (body.member_group.group_name === `/${project.slug}/console/admin` && body.role_id === 2) {
          throw new Error('Harbor create member failed (400)')
        }
      })

      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleUpsert({ projectId: project.id })).resolves.toEqual({
        harbor: expect.objectContaining({
          status: 'KO',
          message: expect.stringContaining('Harbor create member failed'),
        }),
      })

      expect(client.ensureGroupMember).toHaveBeenCalledWith(project.slug, {
        role_id: 2,
        member_group: {
          group_name: `/${project.slug}/console/admin`,
          group_type: 3,
        },
      })
    })

    it('updates quota when it differs', async () => {
      client.listQuotas.mockResolvedValueOnce(makeOkResponse([{ ref: { id: 123 }, hard: { storage: -1 } }]))
      const project = makeProjectWithDetails({
        slug: 'myproj',
        plugins: [
          { pluginName: PLUGIN_NAME, key: REGISTRY_CONFIG_KEY_QUOTA_HARD_LIMIT, value: '1024' },
        ],
      })
      datastore.getProject.mockResolvedValue(project)

      await service.handleUpsert({ projectId: project.id })

      expect(client.updateQuota).toHaveBeenCalledWith(123, 1024)
    })

    it('reuses robot secret when vault secret host matches', async () => {
      const project = makeProjectWithDetails()
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+${ROBOT_NAME_RO}`, duration: 90 }
        yield { id: 12, name: `robot$${project.slug}+${ROBOT_NAME_RW}`, duration: 90 }
      })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(vault.read).toHaveBeenCalledTimes(2)
      expect(vault.read).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/ro-robot`, vaultRobotSecretSchema)
      expect(vault.read).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/rw-robot`, vaultRobotSecretSchema)
      expect(client.getProjectRobots).toHaveBeenCalledTimes(3)
      expect(client.updateRobot).not.toHaveBeenCalled()
      expect(client.ensureRobot).not.toHaveBeenCalled()
      expect(client.deleteRobot).not.toHaveBeenCalled()
      expect(vault.write).not.toHaveBeenCalled()
    })

    it('rotates robot and writes secret when vault secret host differs', async () => {
      const project = makeProjectWithDetails()
      vault.read.mockImplementation(async (path: string) => {
        if (path === `forge/${project.slug}/REGISTRY/ro-robot`) {
          return makeVaultSecret({
            data: {
              HOST: 'other.example',
              DOCKER_CONFIG: '{}',
              USERNAME: `robot$${project.slug}+ro-robot`,
              TOKEN: 'old',
            },
          })
        }
        return makeVaultSecret({
          data: {
            HOST: 'harbor.example',
            DOCKER_CONFIG: '{}',
            USERNAME: `robot$${project.slug}+rw-robot`,
            TOKEN: 'secret',
          },
        })
      })

      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+ro-robot` }
      })
      client.deleteRobot.mockResolvedValue(makeNoContent())
      client.ensureRobot.mockResolvedValue({ id: 22, name: `robot$${project.slug}+ro-robot`, secret: 'newsecret' })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.deleteRobot).toHaveBeenCalledWith(11)
      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({ name: 'ro-robot' }))
      expect(vault.write).toHaveBeenCalledWith(expect.objectContaining({
        HOST: 'harbor.example',
        USERNAME: `robot$${project.slug}+ro-robot`,
        TOKEN: 'newsecret',
      }), `forge/${project.slug}/REGISTRY/ro-robot`)
    })

    it('rotates robot and writes secret when vault secret is expiring', async () => {
      const project = makeProjectWithDetails()
      const old = makeVaultSecret({
        data: {
          HOST: 'harbor.example',
          DOCKER_CONFIG: '{}',
          USERNAME: `robot$${project.slug}+ro-robot`,
          TOKEN: 'old',
        },
      })
      old.metadata.created_time = new Date(Date.now() - 1000 * 60 * 60 * 24 * 120).toISOString()

      vault.read.mockImplementation(async (path: string) => {
        if (path === `forge/${project.slug}/REGISTRY/ro-robot`) return old
        return makeVaultSecret({
          data: {
            HOST: 'harbor.example',
            DOCKER_CONFIG: '{}',
            USERNAME: `robot$${project.slug}+rw-robot`,
            TOKEN: 'secret',
          },
        })
      })

      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+ro-robot` }
      })
      client.deleteRobot.mockResolvedValue(makeNoContent())
      client.ensureRobot.mockResolvedValue({ id: 22, name: `robot$${project.slug}+ro-robot`, secret: 'newsecret' })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.deleteRobot).toHaveBeenCalledWith(11)
      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({ name: 'ro-robot' }))
      expect(vault.write).toHaveBeenCalledWith(expect.objectContaining({
        HOST: 'harbor.example',
        USERNAME: `robot$${project.slug}+ro-robot`,
        TOKEN: 'newsecret',
      }), `forge/${project.slug}/REGISTRY/ro-robot`)
    })

    it('creates robots with the configured expiration duration', async () => {
      const project = makeProjectWithDetails()
      vault.read.mockImplementation(async () => makeVaultSecret({
        data: {
          HOST: 'other.example',
          DOCKER_CONFIG: '{}',
          USERNAME: `robot$${project.slug}+robot`,
          TOKEN: 'old',
        },
      }))

      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+ro-robot` }
      })
      client.deleteRobot.mockResolvedValue(makeNoContent())
      client.ensureRobot.mockResolvedValue({ id: 22, name: `robot$${project.slug}+ro-robot`, secret: 'newsecret' })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: 'ro-robot',
        duration: 90,
      }))
      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: 'rw-robot',
        duration: 90,
      }))
    })

    it('creates the project robot with the configured duration when enabled', async () => {
      const project = makeProjectWithDetails()
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(true)
      client.getProjectByName.mockResolvedValue(makeOkResponse({ project_id: 1, metadata: {} }))
      client.ensureProject.mockResolvedValue({ project_id: 1, metadata: {} })
      vault.read.mockResolvedValue(makeVaultSecret({
        data: {
          HOST: 'other.example',
          DOCKER_CONFIG: '{}',
          USERNAME: `robot$${project.slug}+robot`,
          TOKEN: 'old',
        },
      }))
      client.ensureRobot.mockResolvedValue({ id: 22, name: 'project-robot', secret: 'newsecret' })

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: 'ro-robot',
        duration: 90,
      }))
      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: 'rw-robot',
        duration: 90,
      }))
      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: ROBOT_NAME_PROJECT,
        duration: -1,
      }))
    })

    it('converges a drifted project robot in place without rotating its secret', async () => {
      const project = makeProjectWithDetails()
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(true)
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 42, name: `robot$${project.slug}+${ROBOT_NAME_PROJECT}`, duration: 90 }
      })
      datastore.getProject.mockResolvedValue(project)

      await service.handleUpsert({ projectId: project.id })

      expect(client.updateRobot).toHaveBeenCalledWith(42, expect.objectContaining({
        name: generateRobotFullName(project, ROBOT_NAME_PROJECT),
        duration: -1,
      }))
      expect(client.ensureRobot).not.toHaveBeenCalledWith(expect.objectContaining({ name: ROBOT_NAME_PROJECT }))
      expect(client.deleteRobot).not.toHaveBeenCalled()
      expect(vault.write).not.toHaveBeenCalled()
    })

    it('preserves the disabled state when converging a drifted robot duration', async () => {
      const project = makeProjectWithDetails()
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+${ROBOT_NAME_RO}`, duration: 30, disable: true }
      })
      datastore.getProject.mockResolvedValue(project)

      await service.handleUpsert({ projectId: project.id })

      expect(client.updateRobot).toHaveBeenCalledWith(11, expect.objectContaining({
        name: generateRobotFullName(project, ROBOT_NAME_RO),
        duration: 90,
        disable: true,
      }))
      expect(vault.write).not.toHaveBeenCalled()
    })

    it('recreates a permanent robot missing from Harbor while its vault secret survives', async () => {
      const project = makeProjectWithDetails()
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(true)
      client.getProjectByName.mockResolvedValue(makeOkResponse({ project_id: 1, metadata: {} }))
      client.ensureProject.mockResolvedValue({ project_id: 1, metadata: {} })
      client.ensureRobot.mockResolvedValue({ id: 22, name: `robot$${project.slug}+${ROBOT_NAME_PROJECT}`, secret: 'newsecret' })
      datastore.getProject.mockResolvedValue(project)

      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: ROBOT_NAME_PROJECT,
        duration: -1,
      }))
      expect(vault.write).toHaveBeenCalledWith(expect.objectContaining({
        HOST: 'harbor.example',
        USERNAME: `robot$${project.slug}+${ROBOT_NAME_PROJECT}`,
        TOKEN: 'newsecret',
      }), `forge/${project.slug}/REGISTRY/${ROBOT_NAME_PROJECT}`)
    })

    it('recreates a finite robot missing from Harbor while its vault secret is still recent', async () => {
      const project = makeProjectWithDetails()
      client.ensureRobot.mockResolvedValue({ id: 22, name: `robot$${project.slug}+${ROBOT_NAME_RO}`, secret: 'newsecret' })
      datastore.getProject.mockResolvedValue(project)

      await service.handleUpsert({ projectId: project.id })

      expect(client.ensureRobot).toHaveBeenCalledWith(expect.objectContaining({
        name: ROBOT_NAME_RO,
        duration: 90,
      }))
      expect(vault.write).toHaveBeenCalledWith(expect.objectContaining({
        HOST: 'harbor.example',
        USERNAME: `robot$${project.slug}+${ROBOT_NAME_RO}`,
        TOKEN: 'newsecret',
      }), `forge/${project.slug}/REGISTRY/${ROBOT_NAME_RO}`)
    })

    it('leaves a project robot already matching the configured duration untouched', async () => {
      const project = makeProjectWithDetails()
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(true)
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 42, name: `robot$${project.slug}+${ROBOT_NAME_PROJECT}`, duration: -1 }
      })
      datastore.getProject.mockResolvedValue(project)

      await service.handleUpsert({ projectId: project.id })

      expect(client.updateRobot).not.toHaveBeenCalled()
      expect(vault.write).not.toHaveBeenCalled()
    })

    it('parses plugin config and enables project robot publishing', async () => {
      const project = makeProjectWithDetails({
        plugins: [
          { pluginName: PLUGIN_NAME, key: REGISTRY_CONFIG_KEY_QUOTA_HARD_LIMIT, value: '1gb' },
          { pluginName: PLUGIN_NAME, key: REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT, value: ENABLED },
        ],
      })
      client.getProjectByName.mockResolvedValue(makeOkResponse({ project_id: 1, metadata: {} }))
      client.ensureProject.mockResolvedValue({ project_id: 1, metadata: {} })
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(true)

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.updateQuota).toHaveBeenCalledWith(1, 1024 ** 3)
      expect(vault.read).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/ro-robot`, vaultRobotSecretSchema)
      expect(vault.read).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/rw-robot`, vaultRobotSecretSchema)
      expect(vault.read).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/${ROBOT_NAME_PROJECT}`, vaultRobotSecretSchema)
    })

    it('provisions the project robot from the admin config when the project setting is default', async () => {
      const project = makeProjectWithDetails({
        plugins: [
          { pluginName: PLUGIN_NAME, key: REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT, value: DEFAULT },
        ],
      })
      client.getProjectByName.mockResolvedValue(makeOkResponse({ project_id: 1, metadata: {} }))
      client.ensureProject.mockResolvedValue({ project_id: 1, metadata: {} })
      datastore.getAdminPluginConfig.mockResolvedValue('enabled')
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(true)

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(vault.read).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/${ROBOT_NAME_PROJECT}`, vaultRobotSecretSchema)
    })

    it('revokes the project robot and its vault secret when publishing is disabled', async () => {
      const project = makeProjectWithDetails({
        plugins: [
          { pluginName: PLUGIN_NAME, key: REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT, value: DISABLED },
        ],
      })
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(false)
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 42, name: `robot$${project.slug}+${ROBOT_NAME_PROJECT}` }
      })
      client.deleteRobot.mockResolvedValue(makeNoContent())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(client.deleteRobot).toHaveBeenCalledWith(42)
      expect(vault.delete).toHaveBeenCalledWith(`forge/${project.slug}/REGISTRY/${ROBOT_NAME_PROJECT}`)
      expect(vault.write).not.toHaveBeenCalledWith(expect.anything(), `forge/${project.slug}/REGISTRY/${ROBOT_NAME_PROJECT}`)
    })

    it('is idempotent when the project robot and its vault secret are already gone', async () => {
      const project = makeProjectWithDetails()
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 11, name: `robot$${project.slug}+${ROBOT_NAME_RO}`, duration: 90 }
        yield { id: 12, name: `robot$${project.slug}+${ROBOT_NAME_RW}`, duration: 90 }
      })
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(false)
      vault.delete.mockRejectedValue(new VaultError('NotFound', 'missing'))

      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleUpsert({ projectId: project.id })).resolves.toEqual({
        harbor: expect.objectContaining({ status: 'OK' }),
      })

      expect(client.deleteRobot).not.toHaveBeenCalled()
    })

    it('surfaces a Harbor revocation failure as KO without destroying the vault secret', async () => {
      const project = makeProjectWithDetails()
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(false)
      client.getProjectRobots.mockImplementation(async function* () {
        yield { id: 42, name: `robot$${project.slug}+${ROBOT_NAME_PROJECT}` }
      })
      client.deleteRobot.mockRejectedValue(new Error('Harbor delete robot failed (500)'))

      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleUpsert({ projectId: project.id })).resolves.toEqual({
        harbor: expect.objectContaining({
          status: 'KO',
          message: expect.stringContaining('Harbor delete robot failed'),
        }),
      })

      expect(vault.delete).not.toHaveBeenCalled()
    })

    it('surfaces a robot-listing failure as KO without destroying the vault secret', async () => {
      const project = makeProjectWithDetails()
      registryPlugin.isProjectRobotEnabled.mockResolvedValue(false)
      client.getProjectRobots.mockImplementation(async function* () {
        yield* []
        throw new Error('Harbor list failed (500)')
      })

      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleUpsert({ projectId: project.id })).resolves.toEqual({
        harbor: expect.objectContaining({
          status: 'KO',
          message: expect.stringContaining('Harbor list failed'),
        }),
      })

      expect(vault.delete).not.toHaveBeenCalled()
    })
  })

  describe('handleCron', () => {
    it('should reconcile all projects', async () => {
      client.ensureRobot.mockResolvedValue({ id: 22, secret: 'newsecret' })
      datastore.getAllProjects.mockResolvedValue([
        makeProjectWithDetails({ slug: 'project-1' }),
        makeProjectWithDetails({ slug: 'project-2' }),
      ])

      await service.handleCron()

      expect(client.getGroupMembers).toHaveBeenCalledWith('project-1')
      expect(client.getGroupMembers).toHaveBeenCalledWith('project-2')
    })
  })

  describe('handleDelete', () => {
    it('should delete project when it exists', async () => {
      const project = makeProjectWithDetails()
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })
      expect(client.deleteProjectByName).toHaveBeenCalledWith(project.slug)
    })

    it('should purge repositories before deleting the project', async () => {
      const project = makeProjectWithDetails()
      client.getRepositories.mockImplementation(async function* () {
        yield { name: `${project.slug}/repo-a` }
        yield { name: `${project.slug}/repo-b` }
      })

      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      expect(client.deleteRepository).toHaveBeenCalledTimes(2)
      expect(client.deleteRepository).toHaveBeenCalledWith(project.slug, 'repo-a')
      expect(client.deleteRepository).toHaveBeenCalledWith(project.slug, 'repo-b')
      expect(client.deleteProjectByName).toHaveBeenCalledWith(project.slug)
    })

    it('should surface a Harbor rejection as a KO result', async () => {
      const project = makeProjectWithDetails()
      client.deleteProjectByName.mockResolvedValueOnce({ status: HttpStatus.PRECONDITION_FAILED, data: null })

      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleDelete({ projectId: project.id })).resolves.toEqual({
        harbor: expect.objectContaining({
          status: 'KO',
          message: 'Harbor delete project failed (412)',
        }),
      })
    })

    it('should not delete project when it does not exist', async () => {
      const project = makeProjectWithDetails()
      client.getProjectByName.mockResolvedValueOnce({ status: HttpStatus.NOT_FOUND, data: null })
      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })
      expect(client.deleteProjectByName).not.toHaveBeenCalled()
    })
  })
})
