import type { CreateDeploymentBody, UpdateDeploymentBody } from '@cpn-console/shared'
import type { TestingModule } from '@nestjs/testing'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { AppEventsService } from '../events/app-events.service'
import { DeploymentDatastoreService } from './deployment-datastore.service'
import { makeDeployment, makeDeploymentExternalValuesRef, makeDeploymentSource, makeDeploymentWithRelations } from './deployment-testing.utils'
import { DeploymentService } from './deployment.service'
import { serializeDeployment } from './deployment.utils'

describe('deploymentService', () => {
  let module: TestingModule
  let service: DeploymentService
  let datastore: DeepMockProxy<DeploymentDatastoreService>
  let appEvents: DeepMockProxy<AppEventsService>

  const projectId = '11111111-1111-1111-1111-111111111111'
  const userId = 'user-uuid-1234'
  const requestId = 'request-uuid-5678'
  const deploymentId = '22222222-2222-2222-2222-222222222222'

  const okArgoCDResults = { argocd: { status: 'OK' as const, message: 'Up to date', executionTime: 10 } }

  const validCreateDeployment = {
    name: 'mydeployment',
    projectId,
    environmentId: '33333333-3333-3333-3333-333333333333',
    autosync: true,
    deploymentSources: [
      {
        repositoryId: '44444444-4444-4444-4444-444444444444',
        type: 'git',
        targetRevision: 'main',
        path: '/app',
        helmValuesFiles: 'values.yaml',
        useExternalValues: false,
        valueSources: [],
      },
    ],
  } satisfies CreateDeploymentBody

  const validUpdateDeployment = {
    ...validCreateDeployment,
    deploymentSources: [
      {
        id: '55555555-5555-5555-5555-555555555555',
        repositoryId: '44444444-4444-4444-4444-444444444444',
        type: 'git',
        targetRevision: 'develop',
        path: '/updated-app',
        helmValuesFiles: 'updated-values.yaml',
        useExternalValues: false,
        valueSources: [],
      },
    ],
  } satisfies UpdateDeploymentBody

  beforeEach(async () => {
    datastore = mockDeep<DeploymentDatastoreService>()
    appEvents = mockDeep<AppEventsService>()
    datastore.hasProjectEnvironment.mockResolvedValue(true)
    datastore.hasProjectRepositories.mockResolvedValue(true)

    module = await Test.createTestingModule({
      providers: [
        DeploymentService,
        { provide: DeploymentDatastoreService, useValue: datastore },
        { provide: AppEventsService, useValue: appEvents },
      ],
    }).compile()

    service = module.get<DeploymentService>(DeploymentService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('listByProjectId', () => {
    it('should return deployments by projectId', async () => {
      const deployments = [makeDeploymentWithRelations({ id: deploymentId, projectId })]
      datastore.getDeploymentsByProjectId.mockResolvedValue(deployments)

      const result = await service.listByProjectId(projectId)

      expect(datastore.getDeploymentsByProjectId).toHaveBeenCalledWith(projectId)
      expect(result).toEqual(deployments.map(serializeDeployment))
    })
  })

  describe('createDeployment', () => {
    it('should create deployment and trigger a project reconciliation', async () => {
      const createdDeployment = makeDeployment({ id: deploymentId, projectId })

      datastore.createDeployment.mockResolvedValue(createdDeployment)
      appEvents.emitProjectResourceEvent.mockResolvedValue(okArgoCDResults)

      const result = await service.createDeployment(projectId, validCreateDeployment, userId, requestId)

      expect(datastore.createDeployment).toHaveBeenCalledWith({
        name: validCreateDeployment.name,
        project: { connect: { id: projectId } },
        autosync: validCreateDeployment.autosync,
        environment: { connect: { id: validCreateDeployment.environmentId } },
        deploymentSources: {
          create: validCreateDeployment.deploymentSources.map(source => ({
            type: source.type,
            repository: { connect: { id: source.repositoryId } },
            targetRevision: source.targetRevision,
            path: source.path,
            helmValuesFiles: source.helmValuesFiles,
            internalValueSources: { create: [] },
          })),
        },
      })

      expect(appEvents.emitProjectResourceEvent).toHaveBeenCalledWith('deployment.upsert', projectId, { action: 'Create Deployment', userId, requestId })
      expect(result).toEqual(createdDeployment)
    })

    it('should return the deployment even when the reconciliation fails', async () => {
      const createdDeployment = makeDeployment({ id: deploymentId, projectId })
      datastore.createDeployment.mockResolvedValue(createdDeployment)
      appEvents.emitProjectResourceEvent.mockRejectedValue(new Error('sync error'))

      const result = await service.createDeployment(projectId, validCreateDeployment, userId, requestId)

      expect(result).toEqual(createdDeployment)
    })

    it('should nest internal value sources and external ones under their shared ref', async () => {
      const valueRepositoryId = '77777777-7777-7777-7777-777777777777'
      const createWithValueSources = {
        ...validCreateDeployment,
        deploymentSources: [
          {
            ...validCreateDeployment.deploymentSources[0],
            useExternalValues: true,
            externalValuesRef: { ref: 'infra-values', targetRevision: 'main', repositoryId: valueRepositoryId },
            valueSources: [
              { type: 'internal', path: 'values.yaml' },
              { type: 'external', path: 'values-prod.yaml' },
              { type: 'external', path: 'values-secrets.yaml' },
            ],
          },
        ],
      } satisfies CreateDeploymentBody

      datastore.createDeployment.mockResolvedValue(makeDeployment({ id: deploymentId, projectId }))
      appEvents.emitProjectResourceEvent.mockResolvedValue(okArgoCDResults)

      await service.createDeployment(projectId, createWithValueSources, userId, requestId)

      expect(datastore.createDeployment).toHaveBeenCalledWith(
        expect.objectContaining({
          deploymentSources: {
            create: [
              expect.objectContaining({
                internalValueSources: {
                  create: [
                    { order: 0, path: 'values.yaml' },
                  ],
                },
                externalValuesRef: {
                  create: {
                    ref: 'infra-values',
                    targetRevision: 'main',
                    repository: { connect: { id: valueRepositoryId } },
                    valueSources: {
                      create: [
                        { order: 1, path: 'values-prod.yaml' },
                        { order: 2, path: 'values-secrets.yaml' },
                      ],
                    },
                  },
                },
              }),
            ],
          },
        }),
      )
    })
  })

  describe('createDeployment references', () => {
    it('should reject an environment of another project', async () => {
      datastore.hasProjectEnvironment.mockResolvedValue(false)

      await expect(service.createDeployment(projectId, validCreateDeployment, userId, requestId)).rejects.toThrow(BadRequestException)

      expect(datastore.hasProjectEnvironment).toHaveBeenCalledWith(projectId, validCreateDeployment.environmentId)
      expect(datastore.createDeployment).not.toHaveBeenCalled()
    })

    it('should reject a repository of another project, including the one holding the external values', async () => {
      const source = validCreateDeployment.deploymentSources[0]
      const valueRepositoryId = '77777777-7777-7777-7777-777777777777'
      datastore.hasProjectRepositories.mockResolvedValue(false)

      await expect(service.createDeployment(projectId, {
        ...validCreateDeployment,
        deploymentSources: [{
          ...source,
          useExternalValues: true,
          externalValuesRef: { ref: 'infra-values', targetRevision: 'main', repositoryId: valueRepositoryId },
          valueSources: [{ type: 'external', path: 'values.yaml' }],
        }],
      }, userId, requestId)).rejects.toThrow(BadRequestException)

      expect(datastore.hasProjectRepositories).toHaveBeenCalledWith(projectId, [source.repositoryId, valueRepositoryId])
      expect(datastore.createDeployment).not.toHaveBeenCalled()
    })
  })

  describe('updateDeployment', () => {
    it('should update deployment and trigger a project reconciliation', async () => {
      const existingDeployment = makeDeploymentWithRelations({
        id: deploymentId,
        projectId,
        deploymentSources: [
          makeDeploymentSource({ id: '55555555-5555-5555-5555-555555555555', deploymentId }),
          makeDeploymentSource({ id: '66666666-6666-6666-6666-666666666666', deploymentId }),
        ],
      })

      const updatedDeployment = makeDeployment({ id: deploymentId, projectId })

      datastore.getProjectDeployment.mockResolvedValue(existingDeployment)
      datastore.updateDeployment.mockResolvedValue(updatedDeployment)
      appEvents.emitProjectResourceEvent.mockResolvedValue(okArgoCDResults)

      const result = await service.updateDeployment(projectId, deploymentId, validUpdateDeployment, userId, requestId)

      expect(datastore.updateDeployment).toHaveBeenCalledWith(
        deploymentId,
        expect.objectContaining({
          name: validUpdateDeployment.name,
          deploymentSources: {
            deleteMany: {
              id: { in: ['66666666-6666-6666-6666-666666666666'] },
            },
            create: expect.any(Array),
            update: expect.any(Array),
          },
        }),
      )

      expect(appEvents.emitProjectResourceEvent).toHaveBeenCalledWith('deployment.upsert', projectId, { action: 'Update Deployment', userId, requestId })
      expect(result).toEqual(updatedDeployment)
    })

    it('should delete the external ref (and with it its files) of a kept source that stops using external values', async () => {
      const sourceId = '55555555-5555-5555-5555-555555555555'
      datastore.getProjectDeployment.mockResolvedValue(makeDeploymentWithRelations({
        id: deploymentId,
        projectId,
        deploymentSources: [makeDeploymentSource({
          id: sourceId,
          deploymentId,
          externalValuesRef: makeDeploymentExternalValuesRef({ deploymentSourceId: sourceId }),
        })],
      }))
      datastore.updateDeployment.mockResolvedValue(makeDeployment({ id: deploymentId, projectId }))
      appEvents.emitProjectResourceEvent.mockResolvedValue(okArgoCDResults)

      await service.updateDeployment(projectId, deploymentId, validUpdateDeployment, userId, requestId)

      expect(datastore.updateDeployment).toHaveBeenCalledWith(
        deploymentId,
        expect.objectContaining({
          deploymentSources: expect.objectContaining({
            update: [
              {
                where: { id: sourceId },
                data: expect.objectContaining({
                  externalValuesRef: { delete: true },
                }),
              },
            ],
          }),
        }),
      )
    })

    it('should not update a deployment that is not in the project', async () => {
      datastore.getProjectDeployment.mockResolvedValue(null)

      await expect(
        service.updateDeployment(projectId, deploymentId, validUpdateDeployment, userId, requestId),
      ).rejects.toThrow(NotFoundException)

      expect(datastore.getProjectDeployment).toHaveBeenCalledWith(projectId, deploymentId)
      expect(datastore.updateDeployment).not.toHaveBeenCalled()
    })

    it('should reject an environment or a repository of another project', async () => {
      datastore.getProjectDeployment.mockResolvedValue(makeDeploymentWithRelations({ id: deploymentId, projectId }))

      datastore.hasProjectEnvironment.mockResolvedValueOnce(false)
      await expect(
        service.updateDeployment(projectId, deploymentId, validUpdateDeployment, userId, requestId),
      ).rejects.toThrow(BadRequestException)

      datastore.hasProjectRepositories.mockResolvedValueOnce(false)
      await expect(
        service.updateDeployment(projectId, deploymentId, validUpdateDeployment, userId, requestId),
      ).rejects.toThrow(BadRequestException)

      expect(datastore.updateDeployment).not.toHaveBeenCalled()
    })

    it('should return the deployment even when the reconciliation fails', async () => {
      const existingDeployment = makeDeploymentWithRelations({
        id: deploymentId,
        projectId,
        deploymentSources: [
          makeDeploymentSource({ id: '55555555-5555-5555-5555-555555555555', deploymentId }),
        ],
      })
      const updatedDeployment = makeDeployment({ id: deploymentId, projectId })
      datastore.getProjectDeployment.mockResolvedValue(existingDeployment)
      datastore.updateDeployment.mockResolvedValue(updatedDeployment)
      appEvents.emitProjectResourceEvent.mockRejectedValue(new Error('sync error'))

      const result = await service.updateDeployment(projectId, deploymentId, validUpdateDeployment, userId, requestId)

      expect(result).toEqual(updatedDeployment)
    })
  })

  describe('deleteDeployment', () => {
    it('should delete deployment and trigger a project reconciliation', async () => {
      datastore.getProjectDeployment.mockResolvedValue(makeDeploymentWithRelations({ id: deploymentId, projectId }))
      datastore.deleteDeployment.mockResolvedValue(makeDeployment({ id: deploymentId, projectId }))
      appEvents.emitProjectResourceEvent.mockResolvedValue(okArgoCDResults)

      await service.deleteDeployment(projectId, deploymentId, userId, requestId)

      expect(datastore.deleteDeployment).toHaveBeenCalledWith(deploymentId)
      expect(appEvents.emitProjectResourceEvent).toHaveBeenCalledWith('deployment.upsert', projectId, { action: 'Delete Deployment', userId, requestId })
    })

    it('should not delete a deployment that is not in the project', async () => {
      datastore.getProjectDeployment.mockResolvedValue(null)

      await expect(service.deleteDeployment(projectId, deploymentId, userId, requestId)).rejects.toThrow(NotFoundException)

      expect(datastore.getProjectDeployment).toHaveBeenCalledWith(projectId, deploymentId)
      expect(datastore.deleteDeployment).not.toHaveBeenCalled()
    })

    it('should resolve even when the reconciliation fails', async () => {
      datastore.getProjectDeployment.mockResolvedValue(makeDeploymentWithRelations({ id: deploymentId, projectId }))
      datastore.deleteDeployment.mockResolvedValue(makeDeployment({ id: deploymentId, projectId }))
      appEvents.emitProjectResourceEvent.mockRejectedValue(new Error('sync error'))

      await expect(service.deleteDeployment(projectId, deploymentId, userId, requestId)).resolves.toBeUndefined()
    })
  })

  describe('deleteAllDeploymentsByProjectId', () => {
    it('should delete all deployments and upsert project', async () => {
      datastore.deleteAllDeploymentsByProjectId.mockResolvedValue({ count: 1 })

      await service.deleteAllDeploymentsByProjectId(projectId)

      expect(datastore.deleteAllDeploymentsByProjectId).toHaveBeenCalledWith(projectId)
      expect(appEvents.emitProjectResourceEvent).toHaveBeenCalledWith('deployment.delete', projectId, { action: 'Delete all project deployments' })
    })
  })
})
