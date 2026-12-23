import type { TestingModule } from '@nestjs/testing'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { baseConfigFactory } from '../config/base.config'
import { AdminRoleController } from '../modules/core/admin-role/admin-role.controller'
import { AdminRoleService } from '../modules/core/admin-role/admin-role.service'
import { AdminTokenController } from '../modules/core/admin-token/admin-token.controller'
import { AdminTokenService } from '../modules/core/admin-token/admin-token.service'
import { AuthController } from '../modules/core/auth/auth.controller'
import { AuthUserService } from '../modules/core/auth/auth.service'
import { ClusterController } from '../modules/core/cluster/cluster.controller'
import { ClusterService } from '../modules/core/cluster/cluster.service'
import { DeploymentController } from '../modules/core/deployment/deployment.controller'
import { DeploymentService } from '../modules/core/deployment/deployment.service'
import { EnvironmentController } from '../modules/core/environment/environment.controller'
import { EnvironmentService } from '../modules/core/environment/environment.service'
import { HealthzController } from '../modules/core/healthz/healthz.controller'
import { HealthzService } from '../modules/core/healthz/healthz.service'
import { LogController } from '../modules/core/log/log.controller'
import { LogService } from '../modules/core/log/log.service'
import { ProjectBulkController } from '../modules/core/project-bulk/project-bulk.controller'
import { ProjectBulkService } from '../modules/core/project-bulk/project-bulk.service'
import { ProjectHooksController } from '../modules/core/project-hooks/project-hooks.controller'
import { ProjectHooksService } from '../modules/core/project-hooks/project-hooks.service'
import { ProjectMembersController } from '../modules/core/project-members/project-members.controller'
import { ProjectMembersService } from '../modules/core/project-members/project-members.service'
import { ProjectRolesController } from '../modules/core/project-roles/project-roles.controller'
import { ProjectRolesService } from '../modules/core/project-roles/project-roles.service'
import { ProjectSecretsController } from '../modules/core/project-secrets/project-secrets.controller'
import { ProjectSecretsService } from '../modules/core/project-secrets/project-secrets.service'
import { ProjectServicesController } from '../modules/core/project-services/project-services.controller'
import { ProjectServicesService } from '../modules/core/project-services/project-services.service'
import { ProjectController } from '../modules/core/project/project.controller'
import { ProjectService } from '../modules/core/project/project.service'
import { RepositoryController } from '../modules/core/repository/repository.controller'
import { RepositoryService } from '../modules/core/repository/repository.service'
import { ServiceChainController } from '../modules/core/service-chain/service-chain.controller'
import { ServiceChainService } from '../modules/core/service-chain/service-chain.service'
import { ServiceMonitorController } from '../modules/core/service-monitor/service-monitor.controller'
import { ServiceMonitorService } from '../modules/core/service-monitor/service-monitor.service'
import { StageController } from '../modules/core/stage/stage.controller'
import { StageService } from '../modules/core/stage/stage.service'
import { SystemConfigController } from '../modules/core/system-config/system-config.controller'
import { SystemConfigService } from '../modules/core/system-config/system-config.service'
import { SystemSettingsController } from '../modules/core/system-settings/system-settings.controller'
import { SystemSettingsService } from '../modules/core/system-settings/system-settings.service'
import { UserTokensController } from '../modules/core/user-tokens/user-tokens.controller'
import { UserTokensService } from '../modules/core/user-tokens/user-tokens.service'
import { UserController } from '../modules/core/user/user.controller'
import { UserService } from '../modules/core/user/user.service'
import { VersionController } from '../modules/core/version/version.controller'
import { ZoneController } from '../modules/core/zone/zone.controller'
import { ZoneService } from '../modules/core/zone/zone.service'
import { AuthService } from '../modules/infrastructure/auth/auth.service'
import { ProjectPermissionLoaderService } from '../modules/infrastructure/permission/project/project-loader.service'
import { ProjectPermissionPolicy } from '../modules/infrastructure/permission/project/project.policy'
import { ProjectPermissionService } from '../modules/infrastructure/permission/project/project.service'
import { UserPermissionPolicy } from '../modules/infrastructure/permission/user/user-policy.service'
import { UserPermissionService } from '../modules/infrastructure/permission/user/user.service'
import { schemaComponents } from './schemas'
import { createSwaggerDocument } from './swagger-document'

describe('swaggerDocument', () => {
  let module: TestingModule
  let service: { listClustersForUser: ReturnType<typeof vi.fn> }

  beforeEach(async () => {
    service = { listClustersForUser: vi.fn().mockResolvedValue([]) }

    module = await Test.createTestingModule({
      controllers: [ClusterController],
      providers: [
        { provide: ClusterService, useValue: service },
        { provide: AuthService, useValue: { authenticate: vi.fn() } },
        UserPermissionService,
        UserPermissionPolicy,
      ],
    }).compile()
  })

  const buildDocument = () => {
    const app = module.createNestApplication(new FastifyAdapter())
    const document = createSwaggerDocument(app)
    void app.close()
    return document
  }

  it('should be generated from the controllers annotations', () => {
    const document = buildDocument()

    expect(document.info.title).toBe('Console Cloud π Native')
    expect(document.info.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(document.info.description).toContain('x-dso-token')
    expect(Object.keys(document.paths).every(path => path.startsWith('/api/v1/clusters'))).toBe(true)
  })

  it('should declare both security schemes and apply them globally', () => {
    const document = buildDocument()

    expect(document.components.securitySchemes.dsoToken).toMatchObject({ type: 'apiKey', in: 'header', name: 'x-dso-token' })
    expect(document.components.securitySchemes.keycloakJwt).toMatchObject({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    expect(document.security).toEqual([{ dsoToken: [] }, { keycloakJwt: [] }])
    for (const methods of Object.values(document.paths)) {
      for (const operation of Object.values(methods)) {
        expect(operation.tags).toEqual(['clusters'])
      }
    }
  })

  it('should expose the registered zod schemas as OpenAPI components', () => {
    const document = buildDocument()

    expect(Object.keys(document.components.schemas).sort()).toEqual(Object.keys(schemaComponents).sort())
    const cluster = document.components.schemas.CleanedClusterSchema
    expect(cluster.type).toBe('object')
    expect(cluster.properties).toHaveProperty('id')
  })
})

describe('swaggerDocument full api', () => {
  let module: TestingModule

  const controllers = [
    AdminRoleController,
    AdminTokenController,
    AuthController,
    ClusterController,
    DeploymentController,
    EnvironmentController,
    HealthzController,
    LogController,
    ProjectBulkController,
    ProjectHooksController,
    ProjectMembersController,
    ProjectRolesController,
    ProjectSecretsController,
    ProjectServicesController,
    ProjectController,
    RepositoryController,
    ServiceChainController,
    ServiceMonitorController,
    StageController,
    SystemConfigController,
    SystemSettingsController,
    UserTokensController,
    UserController,
    VersionController,
    ZoneController,
  ]

  const stubbedServices = [
    AdminRoleService,
    AdminTokenService,
    AuthUserService,
    ClusterService,
    DeploymentService,
    EnvironmentService,
    HealthzService,
    LogService,
    ProjectPermissionLoaderService,
    ProjectBulkService,
    ProjectHooksService,
    ProjectMembersService,
    ProjectRolesService,
    ProjectSecretsService,
    ProjectService,
    ProjectServicesService,
    RepositoryService,
    ServiceChainService,
    ServiceMonitorService,
    StageService,
    SystemConfigService,
    SystemSettingsService,
    UserTokensService,
    UserService,
    ZoneService,
  ]

  beforeEach(async () => {
    module = await Test.createTestingModule({
      controllers,
      providers: [
        ...stubbedServices.map(service => ({ provide: service, useValue: {} })),
        { provide: baseConfigFactory.KEY, useValue: { appVersion: '0.0.0-test' } },
        { provide: AuthService, useValue: { authenticate: vi.fn() } },
        { provide: ProjectPermissionService, useValue: {} },
        { provide: ProjectPermissionPolicy, useValue: {} },
        UserPermissionService,
        UserPermissionPolicy,
      ],
    }).compile()
  })

  const buildDocument = () => {
    const app = module.createNestApplication(new FastifyAdapter())
    const document = createSwaggerDocument(app)
    void app.close()
    return document
  }

  const operations = () =>
    Object.values(buildDocument().paths).flatMap(path => Object.values(path))

  it('should expose the 79 audited routes with mandatory metadata', () => {
    const ops = operations()

    expect(ops).toHaveLength(79)
    const operationIds = ops.map(operation => operation.operationId)
    expect(new Set(operationIds).size).toBe(operationIds.length)
    for (const operation of ops) {
      expect(operation.summary).toBeTruthy()
      expect(operation.tags).toBeTruthy()
      const statuses = Object.keys(operation.responses ?? {})
      expect(statuses.some(status => +status >= 200 && +status < 300)).toBe(true)
      expect(statuses.some(status => +status >= 400)).toBe(true)
    }
  })

  it('should only reference the declared security schemes', () => {
    const schemes = ['dsoToken', 'keycloakJwt']

    for (const operation of operations()) {
      const security = operation.security ?? []
      expect(Array.isArray(security)).toBe(true)
      for (const requirement of security) {
        for (const scheme of Object.keys(requirement)) {
          expect(schemes).toContain(scheme)
        }
      }
    }
  })

  it('should only open the routes without an authentication guard', () => {
    const publicOperationIds = [
      'Users.getMatchingUsers',
      'Services.getServiceHealth',
      'Zones.listZones',
      'SystemSettings.listSystemSettings',
      'System.getVersion',
      'System.getHealth',
      'Stages.listStages',
    ]

    for (const operation of operations()) {
      const expected = publicOperationIds.includes(operation.operationId) ? [] : undefined
      expect(operation.security).toEqual(expected)
    }
  })

  it('should describe the access requirements of every route', () => {
    for (const operation of operations()) {
      expect(operation.description).toContain('**Accès**')
    }
  })
})
