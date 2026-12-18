import type { ConfigType } from '@nestjs/config'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { generateNamespaceName } from '@cpn-console/shared'
import { faker } from '@faker-js/faker'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { parse, stringify } from 'yaml'
import { argocdConfigFactory } from '../../../config/argocd.config'
import { baseConfigFactory } from '../../../config/base.config'
import { vaultConfigFactory } from '../../../config/vault.config'
import { GitlabClientService } from '../gitlab/gitlab-client.service'
import { makeCommitAction, makeProjectSchema, makeRepositoryTreeSchema } from '../gitlab/gitlab-testing.utils'
import { VaultClientService } from '../vault/vault-client.service'
import { ArgoCDDatastoreService } from './argocd-datastore.service'
import {
  makeClusterWithZone,
  makeProjectDeployment,
  makeProjectDeploymentSource,
  makeProjectEnvironment,
  makeProjectExternalValueSource,
  makeProjectExternalValuesRef,
  makeProjectInternalValueSource,
  makeProjectRepository,
  makeProjectWithDetails,
} from './argocd-testing.utils'
import { ArgoCDService } from './argocd.service'
import { generateClusterSecretData } from './argocd.utils'

describe('argoCDService', () => {
  let service: ArgoCDService
  let datastore: DeepMockProxy<ArgoCDDatastoreService>
  let gitlab: DeepMockProxy<GitlabClientService>
  let vault: DeepMockProxy<VaultClientService>
  let argocdConfig: DeepMockProxy<ConfigType<typeof argocdConfigFactory>>
  let baseConfig: DeepMockProxy<ConfigType<typeof baseConfigFactory>>
  let vaultConfig: DeepMockProxy<ConfigType<typeof vaultConfigFactory>>

  beforeEach(async () => {
    datastore = mockDeep<ArgoCDDatastoreService>()
    gitlab = mockDeep<GitlabClientService>()
    vault = mockDeep<VaultClientService>()
    argocdConfig = mockDeep<ConfigType<typeof argocdConfigFactory>>({
      namespace: 'argocd',
      url: 'https://argocd.internal',
      internalUrl: undefined,
      extraRepositories: ['repo3'],
      sharedSourceRepositories: ['oci://harbor.internal/<project>/**'],
      dsoEnvChartVersion: 'dso-env-1.6.0',
      dsoNsChartVersion: 'dso-ns-1.1.5',
      vaultDeployVaultConnectionInNs: false,
    })
    baseConfig = mockDeep<ConfigType<typeof baseConfigFactory>>({
      projectsRootDir: 'forge',
    })
    vaultConfig = mockDeep<ConfigType<typeof vaultConfigFactory>>({
      url: 'https://vault.internal',
      kvName: 'kv',
      internalUrl: undefined,
    })

    datastore.getAllZoneSlugs.mockResolvedValue(['zone-1'])

    const module = await Test.createTestingModule({
      providers: [
        ArgoCDService,
        { provide: ArgoCDDatastoreService, useValue: datastore },
        { provide: argocdConfigFactory.KEY, useValue: argocdConfig },
        { provide: baseConfigFactory.KEY, useValue: baseConfig },
        { provide: vaultConfigFactory.KEY, useValue: vaultConfig },
        { provide: GitlabClientService, useValue: gitlab },
        { provide: VaultClientService, useValue: vault },
      ],
    }).compile()

    service = module.get(ArgoCDService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('handleUpsert', () => {
    it('should return OK result when ensureProject succeeds', async () => {
      const mockProject = makeProjectWithDetails({
        slug: 'project-1',
        name: 'Project 1',
        environments: [],
        repositories: [],
        deployments: [],
      })

      const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
      gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
      gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
      gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
      gitlab.listFiles.mockResolvedValue([])
      gitlab.generateCreateOrUpdateAction.mockResolvedValue(null)
      gitlab.maybeCreateCommit.mockResolvedValue(undefined)

      datastore.getProject.mockResolvedValue(mockProject)
      const result = await service.handleUpsert({ projectId: mockProject.id })

      expect(result).toEqual({
        argocd: expect.objectContaining({
          status: 'OK',
          message: 'Up to date',
          executionTime: expect.any(Number),
        }),
      })
    })

    it('should return KO result when ensureProject throws', async () => {
      const mockProject = makeProjectWithDetails({
        slug: 'project-1',
        name: 'Project 1',
        environments: [
          makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
        ],
        repositories: [makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })],
        deployments: [],
      })

      const error = new Error('GitLab unreachable')
      gitlab.ensureInfraGroupRepo.mockRejectedValue(error)

      datastore.getProject.mockResolvedValue(mockProject)
      const result = await service.handleUpsert({ projectId: mockProject.id })

      expect(result).toEqual({
        argocd: expect.objectContaining({
          status: 'KO',
          message: 'GitLab unreachable',
          executionTime: expect.any(Number),
          error,
        }),
      })
    })
  })

  describe('handleDelete', () => {
    it('should delete every project values file in every zone', async () => {
      const mockProject = makeProjectWithDetails({
        slug: 'project-1',
        name: 'Project 1',
        environments: [
          makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
        ],
        repositories: [makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })],
        deployments: [],
      })

      const zone1InfraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra-1' })
      const zone2InfraProject = makeProjectSchema({ id: 200, http_url_to_repo: 'https://gitlab.internal/infra-2' })
      // The project has no environment left in zone-2, its leftovers must still be purged.
      datastore.getAllZoneSlugs.mockResolvedValue(['zone-1', 'zone-2'])
      gitlab.ensureInfraGroupRepo.mockImplementation(async zoneSlug =>
        zoneSlug === 'zone-1' ? zone1InfraProject : zone2InfraProject,
      )
      gitlab.listFiles.mockImplementation(async repo => repo.id === 100
        ? [
            makeRepositoryTreeSchema({ name: 'values.yaml', path: 'Project 1/cluster-1/dev/values.yaml' }),
            makeRepositoryTreeSchema({ name: 'README.md', path: 'Project 1/README.md' }),
          ]
        : [
            makeRepositoryTreeSchema({ name: 'values.yaml', path: 'Project 1/cluster-2/prod/values.yaml' }),
          ])

      datastore.getProject.mockResolvedValue(mockProject)
      const result = await service.handleDelete({ projectId: mockProject.id })

      expect(result).toEqual({
        argocd: expect.objectContaining({ status: 'OK' }),
      })

      expect(gitlab.generateCreateOrUpdateAction).not.toHaveBeenCalled()
      expect(gitlab.listFiles).toHaveBeenCalledWith(zone1InfraProject, { path: 'Project 1/', recursive: true })
      expect(gitlab.listFiles).toHaveBeenCalledWith(zone2InfraProject, { path: 'Project 1/', recursive: true })
      expect(gitlab.maybeCreateCommit).toHaveBeenCalledTimes(2)
      expect(gitlab.maybeCreateCommit).toHaveBeenCalledWith(
        zone1InfraProject,
        'ci: :robot_face: Delete project-1',
        [{ action: 'delete', filePath: 'Project 1/cluster-1/dev/values.yaml' }],
      )
      expect(gitlab.maybeCreateCommit).toHaveBeenCalledWith(
        zone2InfraProject,
        'ci: :robot_face: Delete project-1',
        [{ action: 'delete', filePath: 'Project 1/cluster-2/prod/values.yaml' }],
      )
    })

    it('should not commit when values files are already absent', async () => {
      const mockProject = makeProjectWithDetails({
        slug: 'project-1',
        name: 'Project 1',
        environments: [
          makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
        ],
        repositories: [],
        deployments: [],
      })

      gitlab.ensureInfraGroupRepo.mockResolvedValue(makeProjectSchema({ id: 100 }))
      gitlab.listFiles.mockResolvedValue([])

      datastore.getProject.mockResolvedValue(mockProject)
      const result = await service.handleDelete({ projectId: mockProject.id })

      expect(result).toEqual({
        argocd: expect.objectContaining({ status: 'OK' }),
      })
      expect(gitlab.maybeCreateCommit).not.toHaveBeenCalled()
    })

    it('should return KO result when the cleanup throws', async () => {
      const mockProject = makeProjectWithDetails({
        slug: 'project-1',
        name: 'Project 1',
        environments: [],
        repositories: [],
        deployments: [],
      })

      const error = new Error('GitLab unreachable')
      gitlab.ensureInfraGroupRepo.mockRejectedValue(error)

      datastore.getProject.mockResolvedValue(mockProject)
      const result = await service.handleDelete({ projectId: mockProject.id })

      expect(result).toEqual({
        argocd: expect.objectContaining({
          status: 'KO',
          message: 'GitLab unreachable',
          executionTime: expect.any(Number),
          error,
        }),
      })
    })
  })

  it('should sync project environments', async () => {
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [
        makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
        makeProjectEnvironment({ name: 'prod', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
      ],
      repositories: [makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })],
      plugins: [{ pluginName: 'argocd', key: 'extraRepositories', value: 'repo2' }],
      deployments: [],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    // Verify Gitlab calls
    expect(gitlab.maybeCreateCommit).toHaveBeenCalledTimes(1)
    expect(gitlab.maybeCreateCommit).toHaveBeenCalledWith(
      infraProject,
      'ci: :robot_face: Sync project-1',
      expect.arrayContaining([
        {
          action: 'create',
          content: stringify({
            common: {
              'dso/project': 'Project 1',
              'dso/project.id': mockProject.id,
              'dso/project.slug': 'project-1',
              'dso/environment': 'dev',
              'dso/environment.id': mockProject.environments[0].id,
            },
            argocd: {
              cluster: 'in-cluster',
              namespace: 'argocd',
              project: 'project-1-dev-6293',
              envChartVersion: 'dso-env-1.6.0',
              nsChartVersion: 'dso-ns-1.1.5',
            },
            environment: {
              valueFileRepository: 'https://gitlab.internal/infra',
              valueFileRevision: 'HEAD',
              valueFilePath: 'Project 1/cluster-1/dev/values.yaml',
              consoleAdminGroup: '/console/admin',
              platformAdminGroup: '/console/admin',
              platformReadonlyGroup: '/console/readonly',
              platformSecurityGroup: '/console/security',
              projectAdminGroup: '/project-1/console/admin',
              projectDevopsGroup: '/project-1/console/devops',
              projectDevelopperGroup: '/project-1/console/developer',
              projectOwnerGroup: '/project-1/console/admin',
              projectSecurityGroup: '/project-1/console/security',
              projectReadonlyGroup: '/project-1/console/readonly',
            },
            application: {
              quota: {
                cpu: 1,
                gpu: 0,
                memory: '1Gi',
              },
              sourceRepositories: [
                'https://gitlab.internal/group/project-1/**',
                'oci://harbor.internal/project-1/**',
                'repo2',
              ],
              destination: {
                namespace: generateNamespaceName(mockProject.id, mockProject.environments[0].id),
                name: 'cluster-1',
              },
              namespaceLabels: {},
              autosync: true,
              vault: {
                projectsRootDir: 'forge',
                url: '',
                coreKvName: 'kv',
                roleId: 'role-id',
                secretId: 'secret-id',
              },
              repositories: [
                {
                  id: mockProject.repositories[0].id,
                  name: 'infra-repo',
                  repoURL: `https://gitlab.internal/group/project-1/infra-repo.git`,
                  targetRevision: 'HEAD',
                  path: '.',
                  valueFiles: [],
                  valueSources: [],
                },
              ],
            },
            features: {
              fineGrainedRoles: {
                enabled: true,
              },
            },
          }),
          filePath: 'Project 1/cluster-1/dev/values.yaml',
        },
        {
          action: 'create',
          content: stringify({
            common: {
              'dso/project': 'Project 1',
              'dso/project.id': mockProject.id,
              'dso/project.slug': 'project-1',
              'dso/environment': 'prod',
              'dso/environment.id': mockProject.environments[1].id,
            },
            argocd: {
              cluster: 'in-cluster',
              namespace: 'argocd',
              project: 'project-1-prod-c626',
              envChartVersion: 'dso-env-1.6.0',
              nsChartVersion: 'dso-ns-1.1.5',
            },
            environment: {
              valueFileRepository: 'https://gitlab.internal/infra',
              valueFileRevision: 'HEAD',
              valueFilePath: 'Project 1/cluster-1/prod/values.yaml',
              consoleAdminGroup: '/console/admin',
              platformAdminGroup: '/console/admin',
              platformReadonlyGroup: '/console/readonly',
              platformSecurityGroup: '/console/security',
              projectAdminGroup: '/project-1/console/admin',
              projectDevopsGroup: '/project-1/console/devops',
              projectDevelopperGroup: '/project-1/console/developer',
              projectOwnerGroup: '/project-1/console/admin',
              projectSecurityGroup: '/project-1/console/security',
              projectReadonlyGroup: '/project-1/console/readonly',
            },
            application: {
              quota: {
                cpu: 1,
                gpu: 0,
                memory: '1Gi',
              },
              sourceRepositories: [
                'https://gitlab.internal/group/project-1/**',
                'oci://harbor.internal/project-1/**',
                'repo2',
              ],
              destination: {
                namespace: generateNamespaceName(mockProject.id, mockProject.environments[1].id),
                name: 'cluster-1',
              },
              namespaceLabels: {},
              autosync: true,
              vault: {
                projectsRootDir: 'forge',
                url: '',
                coreKvName: 'kv',
                roleId: 'role-id',
                secretId: 'secret-id',
              },
              repositories: [
                {
                  id: mockProject.repositories[0].id,
                  name: 'infra-repo',
                  repoURL: 'https://gitlab.internal/group/project-1/infra-repo.git',
                  targetRevision: 'HEAD',
                  path: '.',
                  valueFiles: [],
                  valueSources: [],
                },
              ],
            },
            features: {
              fineGrainedRoles: {
                enabled: true,
              },
            },
          }),
          filePath: 'Project 1/cluster-1/prod/values.yaml',
        },
      ]),
    )

    expect(gitlab.listFiles).toHaveBeenCalledWith(infraProject, {
      path: 'Project 1/',
      recursive: true,
    })

    expect(gitlab.generateCreateOrUpdateAction).toHaveBeenCalledTimes(2)
  })

  it('should delete values file when an environment is removed', async () => {
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [
        makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
      ],
      repositories: [makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })],
      deployments: [],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([
      makeRepositoryTreeSchema(
        { name: 'values.yaml', path: 'Project 1/cluster-1/dev/values.yaml' },
      ),
      makeRepositoryTreeSchema(
        { name: 'values.yaml', path: 'Project 1/cluster-1/prod/values.yaml' },
      ),
    ])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    expect(gitlab.maybeCreateCommit).toHaveBeenCalledTimes(1)
    expect(gitlab.maybeCreateCommit).toHaveBeenCalledWith(
      infraProject,
      'ci: :robot_face: Sync project-1',
      expect.arrayContaining([
        expect.objectContaining({
          action: 'create',
          filePath: 'Project 1/cluster-1/dev/values.yaml',
        }),
        {
          action: 'delete',
          filePath: 'Project 1/cluster-1/prod/values.yaml',
        },
      ]),
    )

    expect(gitlab.generateCreateOrUpdateAction).toHaveBeenCalledTimes(1)
  })

  it('should delete leftover values files when the project has no environments', async () => {
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [],
      repositories: [makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })],
      deployments: [],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    // The project no longer has any environment, so the zone must be discovered
    // from the platform zone list rather than from the project's environments.
    datastore.getAllZoneSlugs.mockResolvedValue(['zone-1'])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([
      makeRepositoryTreeSchema(
        { name: 'values.yaml', path: 'Project 1/cluster-1/dev/values.yaml' },
      ),
      makeRepositoryTreeSchema(
        { name: 'values.yaml', path: 'Project 1/cluster-1/prod/values.yaml' },
      ),
    ])

    await expect(service.handleCron()).resolves.not.toThrow()

    expect(gitlab.maybeCreateCommit).toHaveBeenCalledTimes(1)
    expect(gitlab.maybeCreateCommit).toHaveBeenCalledWith(
      infraProject,
      'ci: :robot_face: Sync project-1',
      expect.arrayContaining([
        {
          action: 'delete',
          filePath: 'Project 1/cluster-1/dev/values.yaml',
        },
        {
          action: 'delete',
          filePath: 'Project 1/cluster-1/prod/values.yaml',
        },
      ]),
    )

    expect(gitlab.generateCreateOrUpdateAction).not.toHaveBeenCalled()
  })

  it('should not commit when there is no diff', async () => {
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [
        makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
      ],
      repositories: [makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })],
      deployments: [],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')

    gitlab.generateCreateOrUpdateAction.mockResolvedValue(null)

    await expect(service.handleCron()).resolves.not.toThrow()

    expect(gitlab.maybeCreateCommit).not.toHaveBeenCalled()
  })

  it('should sync project deployments', async () => {
    const mockRepo = makeProjectRepository({ internalRepoName: 'infra-repo', isInfra: true })
    const mockDevEnv = makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } })
    const mockProdEnv = makeProjectEnvironment({ name: 'prod', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } })
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [
        mockDevEnv,
        mockProdEnv,
      ],
      repositories: [mockRepo],
      plugins: [{ pluginName: 'argocd', key: 'extraRepositories', value: 'repo2' }],
      deployments: [
        makeProjectDeployment({
          environment: mockDevEnv,
          deploymentSources: [makeProjectDeploymentSource({ repository: mockRepo, targetRevision: 'dev' })],
        }),
        makeProjectDeployment({
          environment: mockDevEnv,
          deploymentSources: [makeProjectDeploymentSource({ repository: mockRepo, targetRevision: '1.0.0', path: 'service-1' })],
        }),
        makeProjectDeployment({
          environment: mockProdEnv,
          deploymentSources: [makeProjectDeploymentSource({ repository: mockRepo, targetRevision: 'prod' })],
        }),
      ],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    // Verify Gitlab calls
    expect(gitlab.maybeCreateCommit).toHaveBeenCalledTimes(1)
    expect(gitlab.maybeCreateCommit).toHaveBeenCalledWith(
      infraProject,
      'ci: :robot_face: Sync project-1',
      expect.arrayContaining([
        {
          action: 'create',
          content: stringify({
            common: {
              'dso/project': 'Project 1',
              'dso/project.id': mockProject.id,
              'dso/project.slug': 'project-1',
              'dso/environment': 'dev',
              'dso/environment.id': mockProject.environments[0].id,
            },
            argocd: {
              cluster: 'in-cluster',
              namespace: 'argocd',
              project: 'project-1-dev-6293',
              envChartVersion: 'dso-env-1.6.0',
              nsChartVersion: 'dso-ns-1.1.5',
            },
            environment: {
              valueFileRepository: 'https://gitlab.internal/infra',
              valueFileRevision: 'HEAD',
              valueFilePath: 'Project 1/cluster-1/dev/values.yaml',
              consoleAdminGroup: '/console/admin',
              platformAdminGroup: '/console/admin',
              platformReadonlyGroup: '/console/readonly',
              platformSecurityGroup: '/console/security',
              projectAdminGroup: '/project-1/console/admin',
              projectDevopsGroup: '/project-1/console/devops',
              projectDevelopperGroup: '/project-1/console/developer',
              projectOwnerGroup: '/project-1/console/admin',
              projectSecurityGroup: '/project-1/console/security',
              projectReadonlyGroup: '/project-1/console/readonly',
            },
            application: {
              quota: {
                cpu: 1,
                gpu: 0,
                memory: '1Gi',
              },
              sourceRepositories: [
                'https://gitlab.internal/group/project-1/**',
                'oci://harbor.internal/project-1/**',
                'repo2',
              ],
              destination: {
                namespace: generateNamespaceName(mockProject.id, mockDevEnv.id),
                name: 'cluster-1',
              },
              namespaceLabels: {},
              autosync: true,
              vault: {
                projectsRootDir: 'forge',
                url: '',
                coreKvName: 'kv',
                roleId: 'role-id',
                secretId: 'secret-id',
              },
              repositories: [
                {
                  id: mockRepo.id,
                  name: 'infra-repo',
                  repoURL: `https://gitlab.internal/group/project-1/infra-repo.git`,
                  targetRevision: 'dev',
                  path: '.',
                  valueFiles: [],
                  valueSources: [],
                },
                {
                  id: mockRepo.id,
                  name: 'infra-repo',
                  repoURL: `https://gitlab.internal/group/project-1/infra-repo.git`,
                  targetRevision: '1.0.0',
                  path: 'service-1',
                  valueFiles: [],
                  valueSources: [],
                },
              ],
            },
            features: {
              fineGrainedRoles: {
                enabled: true,
              },
            },
          }),
          filePath: 'Project 1/cluster-1/dev/values.yaml',
        },
      ]),
    )

    expect(gitlab.listFiles).toHaveBeenCalledWith(infraProject, {
      path: 'Project 1/',
      recursive: true,
    })

    expect(gitlab.generateCreateOrUpdateAction).toHaveBeenCalledTimes(2) // one per environment with deployments
  })

  it('should not fall back to legacy values when deployment values are already up to date', async () => {
    const deployedRepo = makeProjectRepository({ internalRepoName: 'deployed-repo' })
    const unattachedRepo = makeProjectRepository({ internalRepoName: 'unattached-repo', isInfra: true })
    const mockDevEnv = makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } })
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [mockDevEnv],
      repositories: [deployedRepo, unattachedRepo],
      deployments: [
        makeProjectDeployment({
          environment: mockDevEnv,
          deploymentSources: [makeProjectDeploymentSource({ repository: deployedRepo })],
        }),
      ],
    })

    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(makeProjectSchema({ id: 100 }))
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repo, _ref, filePath: string, content: string) => {
      // The values file already holds the deployment layout; only a legacy one would differ
      return content.includes('unattached-repo') ? makeCommitAction({ filePath, content }) : null
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    expect(gitlab.maybeCreateCommit).not.toHaveBeenCalled()
  })

  it('should generate multi-source valueSources (internal + external) for a deployment', async () => {
    const mockDevEnv = makeProjectEnvironment({
      name: 'dev',
      cluster: {
        id: 'c1',
        label: 'cluster-1',
        zone: { slug: 'zone-1' },
      },
    })
    const mockAppRepo = makeProjectRepository({ internalRepoName: 'app-repo' })
    const mockValueRepo = makeProjectRepository({ internalRepoName: 'infra-values' })
    const mockProject = makeProjectWithDetails({
      name: 'Project 1',
      slug: 'project-1',
      environments: [mockDevEnv],
      repositories: [mockAppRepo, mockValueRepo],
      plugins: [],
      deployments: [
        makeProjectDeployment({
          environment: mockDevEnv,
          deploymentSources: [
            makeProjectDeploymentSource({
              repository: mockAppRepo,
              targetRevision: 'dev',
              internalValueSources: [
                makeProjectInternalValueSource({ order: 0, path: 'values.yaml' }),
              ],
              externalValuesRef: makeProjectExternalValuesRef({
                ref: 'infra-values',
                targetRevision: 'main',
                repository: { internalRepoName: 'infra-values' },
                valueSources: [
                  makeProjectExternalValueSource({ order: 1, path: 'envs/dev/values.yaml' }),
                  makeProjectExternalValueSource({ order: 2, path: 'envs/dev/secrets.yaml' }),
                ],
              }),
            }),
          ],
        }),
      ],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    const actions = gitlab.maybeCreateCommit.mock.calls[0][2]
    const parsedValues = actions
      .filter((action): action is typeof action & { content: string } => 'content' in action)
      .map(action => parse(action.content))
    const values = parsedValues.find(v => v.application?.repositories?.[0]?.valueSources?.length)
    expect(values).toBeDefined()

    expect(values.application.repositories[0].valueSources).toStrictEqual([
      { type: 'internal', path: 'values.yaml' },
      {
        type: 'external',
        ref: 'infra-values',
        repoURL: 'https://gitlab.internal/group/project-1/infra-values.git',
        targetRevision: 'main',
        path: 'envs/dev/values.yaml',
      },
      {
        type: 'external',
        ref: 'infra-values',
        repoURL: 'https://gitlab.internal/group/project-1/infra-values.git',
        targetRevision: 'main',
        path: 'envs/dev/secrets.yaml',
      },
    ])
  })

  it('should keep deployment source value file paths literal', async () => {
    const mockDevEnv = makeProjectEnvironment({
      name: 'dev',
      cluster: {
        id: 'c1',
        label: 'cluster-1',
        zone: { slug: 'zone-1' },
      },
    })
    const mockAppRepo = makeProjectRepository({ internalRepoName: 'app-repo' })
    const mockProject = makeProjectWithDetails({
      name: 'Project 1',
      slug: 'project-1',
      environments: [mockDevEnv],
      repositories: [mockAppRepo],
      plugins: [],
      deployments: [
        makeProjectDeployment({
          environment: mockDevEnv,
          deploymentSources: [
            makeProjectDeploymentSource({
              repository: mockAppRepo,
              targetRevision: 'dev',
              helmValuesFiles: 'values-<env>.yaml',
            }),
          ],
        }),
      ],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    const actions = gitlab.maybeCreateCommit.mock.calls[0][2]
    const parsedValues = actions
      .filter((action): action is typeof action & { content: string } => 'content' in action)
      .map(action => parse(action.content))
    const values = parsedValues.find(v => v.application?.repositories?.[0]?.valueFiles?.length)
    expect(values).toBeDefined()

    expect(values.application.repositories[0].valueFiles).toStrictEqual(['values-<env>.yaml'])
  })

  it('should omit shared source repositories when none are configured', async () => {
    argocdConfig.sharedSourceRepositories = []
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [
        makeProjectEnvironment({ name: 'dev', cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
      ],
      repositories: [],
      plugins: [{ pluginName: 'argocd', key: 'extraRepositories', value: 'repo2' }],
      deployments: [],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    const actions = gitlab.maybeCreateCommit.mock.calls[0][2]
    const values = actions
      .filter((action): action is typeof action & { content: string } => 'content' in action)
      .map(action => parse(action.content))
      .find(v => v.application?.sourceRepositories)
    expect(values).toBeDefined()

    expect(values.application.sourceRepositories).toStrictEqual([
      'https://gitlab.internal/group/project-1/**',
      'repo2',
    ])
  })

  it.each([
    ['valid labels', { team: 'alpha', 'example.com/cost-center': '1234' }, { team: 'alpha', 'example.com/cost-center': '1234' }],
    ['a stored reserved key', { team: 'alpha', 'pod-security.kubernetes.io/enforce': 'privileged' }, {}],
    ['a stored non-object value', null, {}],
  ])('should write the environment namespace labels with %s', async (_, labels, expected) => {
    const mockProject = makeProjectWithDetails({
      slug: 'project-1',
      name: 'Project 1',
      environments: [
        makeProjectEnvironment({ name: 'dev', labels, cluster: { id: 'c1', label: 'cluster-1', zone: { slug: 'zone-1' } } }),
      ],
      repositories: [],
      plugins: [],
      deployments: [],
    })

    const infraProject = makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' })
    datastore.getAllProjects.mockResolvedValue([mockProject])
    gitlab.ensureInfraGroupRepo.mockResolvedValue(infraProject)
    gitlab.ensureProjectGroupPublicUrl.mockResolvedValue('https://gitlab.internal/group')
    gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/infra-repo')
    gitlab.listFiles.mockResolvedValue([])
    vault.getAuthApproleRoleRoleId.mockResolvedValue('role-id')
    vault.ensureAuthApproleRoleSecretId.mockResolvedValue('secret-id')
    gitlab.generateCreateOrUpdateAction.mockImplementation(async (_repoId, _ref, filePath: string, content: string) => {
      return makeCommitAction({ filePath, content })
    })

    await expect(service.handleCron()).resolves.not.toThrow()

    const actions = gitlab.maybeCreateCommit.mock.calls[0][2]
    const values = actions
      .filter((action): action is typeof action & { content: string } => 'content' in action)
      .map(action => parse(action.content))
      .find(v => v.application)
    expect(values.application.namespaceLabels).toStrictEqual(expected)
  })

  describe('cluster events', () => {
    it('serializes the argocd cluster secret config field as JSON', () => {
      const secret = generateClusterSecretData(
        { label: 'review-cluster', clusterResources: true },
        { cluster: { tlsServerName: 'example.com' }, user: { token: 'tok' } },
      )

      const config = JSON.parse(secret.config)
      expect(config.bearerToken).toBe('tok')
      expect(config.tlsClientConfig.serverName).toBe('example.com')
    })

    it('passes the zone slug and excludes the deleted cluster label from the values', async () => {
      datastore.getCluster.mockResolvedValue(makeClusterWithZone())
      datastore.getZoneClusterNames.mockResolvedValue(['review-cluster'])
      datastore.getZoneSlug.mockResolvedValue(null)
      gitlab.ensureInfraGroupRepo.mockResolvedValue(makeProjectSchema({ id: 100, http_url_to_repo: 'https://gitlab.internal/infra' }))
      gitlab.generateCreateOrUpdateAction.mockResolvedValue(null)

      const result = await service.handleClusterDelete({ clusterId: faker.string.uuid() })

      expect(result.argocd?.status).toBe('OK')
      expect(datastore.getZoneClusterNames).toHaveBeenCalledWith('zone-review', 'review-cluster')
    })

    it.each<[field: 'role-id' | 'secret-id']>([
      ['role-id'],
      ['secret-id'],
    ])('does not commit zone values when the %s cannot be fetched', async (field) => {
      datastore.getCluster.mockResolvedValue(makeClusterWithZone())
      if (field === 'role-id') {
        vault.getAuthApproleRoleRoleId.mockRejectedValue(new Error('missing'))
        vault.ensureAuthApproleRoleSecretId.mockResolvedValue('valid-secret')
      } else {
        vault.getAuthApproleRoleRoleId.mockResolvedValue('valid-role')
        vault.ensureAuthApproleRoleSecretId.mockRejectedValue(new Error('missing'))
      }

      const result = await service.handleClusterUpsert({ clusterId: faker.string.uuid() })

      expect(result.argocd?.status).toBe('KO')
      expect(result.argocd?.message).toBe('missing')
      expect(gitlab.maybeCreateCommit).not.toHaveBeenCalled()
    })
  })
})
