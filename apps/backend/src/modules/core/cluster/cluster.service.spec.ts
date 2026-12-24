import type { ConfigType } from '@nestjs/config'
import type { Cluster, Prisma, Project } from '@prisma/client'
import type { DeepMockProxy } from 'vitest-mock-extended'
import type { ClusterDetailsRecord } from './cluster-queries.utils'
import { ADMIN_PERMS } from '@cpn-console/shared'
import { faker } from '@faker-js/faker'
import { BadRequestException, UnprocessableEntityException } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { baseConfigFactory } from '../../../config/base.config'
import { PrismaService } from '../../infrastructure/database/prisma.service'
import { makeEnvironment } from '../environment/environment-testing.utils'
import { AppEventsService } from '../events/app-events.service'
import { makeProject } from '../project/project-testing.utils'
import {
  makeCluster,
  makeClusterDetailsRecord,
  makeClusterListRecord,
  makeCreateClusterBody,
  makeKubeconfig,
} from './cluster-testing.utils'
import { ClusterService } from './cluster.service'

describe('clusterService', () => {
  let service: ClusterService
  let prisma: DeepMockProxy<PrismaService>
  let events: DeepMockProxy<EventEmitter2>
  let baseConfig: DeepMockProxy<ConfigType<typeof baseConfigFactory>>
  let appEvents: DeepMockProxy<AppEventsService>

  beforeEach(async () => {
    prisma = mockDeep<PrismaService>()
    prisma.$transaction.mockImplementation(async callback => callback(prisma))
    events = mockDeep<EventEmitter2>()
    baseConfig = mockDeep<ConfigType<typeof baseConfigFactory>>()
    appEvents = mockDeep<AppEventsService>()
    appEvents.emitClusterEvent.mockResolvedValue({})

    const moduleRef = await Test.createTestingModule({
      providers: [
        ClusterService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: events },
        { provide: baseConfigFactory.KEY, useValue: baseConfig },
        { provide: AppEventsService, useValue: appEvents },
      ],
    }).compile()

    service = moduleRef.get(ClusterService)
  })

  it('lists raw cluster records for an admin', async () => {
    const record = makeClusterListRecord({ infos: null })
    prisma.cluster.findMany.mockResolvedValue([record])

    const result = await service.listClustersForUser({ userId: 'admin-1', adminPermissions: ADMIN_PERMS.LIST_CLUSTERS })

    expect(result).toEqual([record])
  })

  it('passes the authorized user filter when listing clusters', async () => {
    prisma.cluster.findMany.mockResolvedValue([])

    const userId = faker.string.uuid()
    await service.listClustersForUser({ userId })

    expect(prisma.cluster.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: expect.any(Array) },
    }))
  })

  it('returns cluster usage from the aggregate', async () => {
    const usage = { cpu: 1, gpu: 0, memory: 8 }
    prisma.environment.aggregate.mockResolvedValue({
      _sum: { cpu: 1, gpu: 0, memory: 8 },
      _count: { _all: 1 },
      _avg: { cpu: null, gpu: null, memory: null },
      _min: { cpu: null, gpu: null, memory: null },
      _max: { cpu: null, gpu: null, memory: null },
    })

    const result = await service.getClusterUsage(faker.string.uuid())

    expect(result).toEqual(usage)
  })

  it('creates a cluster, links projects and stages, and emits the cluster event', async () => {
    const record = makeClusterListRecord()
    const cluster = makeCluster()
    const details = makeClusterDetailsRecord()
    prisma.cluster.findUnique.mockResolvedValue(null)
    prisma.cluster.create.mockResolvedValue(cluster)
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(details)

    const result = await service.createCluster(
      {
        label: record.label,
        infos: record.infos ?? '',
        clusterResources: record.clusterResources,
        privacy: record.privacy,
        zoneId: record.zoneId,
        cpu: record.cpu,
        gpu: record.gpu,
        memory: record.memory,
        projectIds: ['project-1'],
        stageIds: ['stage-1'],
        kubeconfig: { cluster: { tlsServerName: 'example.com' }, user: {} },
      },
      faker.string.uuid(),
      faker.string.uuid(),
    )

    expect(result.id).toEqual(details.id)
    expect(prisma.cluster.create).toHaveBeenCalled()
    expect(prisma.cluster.update).toHaveBeenCalled()
    expect(appEvents.emitClusterEvent).toHaveBeenCalledWith('cluster.upsert', expect.objectContaining({ clusterId: cluster.id }), expect.any(Object))
  })

  it('rejects cluster creation when a plugin reports KO', async () => {
    prisma.cluster.findUnique.mockResolvedValue(null)
    prisma.cluster.create.mockResolvedValue(makeCluster())
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(makeClusterDetailsRecord())
    appEvents.emitClusterEvent.mockResolvedValue({ gitlab: { status: 'KO', message: 'boom', executionTime: 1, error: new Error('boom') } })

    await expect(
      service.createCluster(
        makeCreateClusterBody({
          label: 'ko-cluster',
          infos: '',
          clusterResources: false,
          privacy: 'public',
        }),
        faker.string.uuid(),
        faker.string.uuid(),
      ),
    ).rejects.toThrow(UnprocessableEntityException)
  })

  it('rejects cluster creation when the label is already taken', async () => {
    prisma.cluster.findUnique.mockResolvedValue(makeCluster())

    await expect(
      service.createCluster(
        {
          label: 'taken',
          infos: '',
          clusterResources: true,
          privacy: 'public',
          zoneId: faker.string.uuid(),
          cpu: 1,
          gpu: 0,
          memory: 1,
          stageIds: [],
          kubeconfig: { cluster: { tlsServerName: 'example.com' }, user: {} },
        },
        faker.string.uuid(),
        faker.string.uuid(),
      ),
    ).rejects.toThrow('Ce label existe déjà')
  })

  it('updates cluster fields and emits the cluster event', async () => {
    const record = makeClusterDetailsRecord()
    prisma.cluster.findUnique.mockResolvedValue(record)
    prisma.cluster.update.mockResolvedValue(record)
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(record)

    const result = await service.updateCluster(
      { label: 'new-label' },
      record.id,
      faker.string.uuid(),
      faker.string.uuid(),
    )

    expect(result.id).toEqual(record.id)
    expect(prisma.cluster.update).toHaveBeenCalled()
    expect(appEvents.emitClusterEvent).toHaveBeenCalledWith('cluster.upsert', expect.objectContaining({ clusterId: record.id }), expect.any(Object))
  })

  describe('kubeconfig credentials on update', () => {
    const storedCluster = { server: 'https://k8s.example.com', tlsServerName: 'k8s.example.com' }

    function mockStoredKubeconfig(user: Prisma.JsonObject) {
      const record = makeClusterDetailsRecord({ kubeconfig: makeKubeconfig({ user, cluster: storedCluster }) })
      prisma.cluster.findUnique.mockResolvedValue(record)
      prisma.cluster.update.mockResolvedValue(record)
      prisma.cluster.findUniqueOrThrow.mockResolvedValue(record)
      return record
    }

    it.each([
      ['keeps the stored ones when none are sent', {}, undefined],
      ['replaces them when new ones are sent', { token: 'new' }, { token: 'new' }],
    ])('%s', async (_name, user, expectedUser) => {
      const record = mockStoredKubeconfig({ token: 'stored' })
      const cluster = { ...storedCluster, skipTLSVerify: true }

      await service.updateCluster({ kubeconfig: { cluster, user } }, record.id, 'u', 'r')

      expect(prisma.cluster.update).toHaveBeenCalledWith({
        where: { id: record.id },
        data: { kubeconfig: { update: { user: expectedUser, cluster } } },
      })
    })

    it('requires them when the server changes', async () => {
      const record = mockStoredKubeconfig({ token: 'stored' })

      await expect(service.updateCluster({
        kubeconfig: { cluster: { ...storedCluster, server: 'https://other.example.com' }, user: {} },
      }, record.id, 'u', 'r')).rejects.toThrow(BadRequestException)

      expect(prisma.cluster.update).not.toHaveBeenCalled()
    })
  })

  it('rejects updating a missing cluster', async () => {
    prisma.cluster.findUnique.mockResolvedValue(null)

    await expect(
      service.updateCluster({ label: 'new' }, faker.string.uuid(), faker.string.uuid(), faker.string.uuid()),
    ).rejects.toThrow('Cluster not found')
  })

  it('deletes a cluster after a successful reconcile, event before delete', async () => {
    const record = makeClusterListRecord()
    prisma.environment.findFirst.mockResolvedValue(null)
    prisma.cluster.delete.mockResolvedValue(record)

    const forcedCount = await service.deleteCluster({
      clusterId: record.id,
      userId: faker.string.uuid(),
      requestId: faker.string.uuid(),
    })

    expect(forcedCount).toBe(0)
    expect(appEvents.emitClusterEvent).toHaveBeenCalledBefore(prisma.cluster.delete)
    expect(appEvents.emitClusterEvent).toHaveBeenCalledWith('cluster.delete', expect.objectContaining({ clusterId: record.id }), expect.any(Object))
  })

  it('rejects cluster deletion and keeps the row when a plugin reports KO', async () => {
    const record = makeClusterListRecord()
    prisma.environment.findFirst.mockResolvedValue(null)
    appEvents.emitClusterEvent.mockResolvedValue({ gitlab: { status: 'KO', message: 'boom', executionTime: 1, error: new Error('boom') } })

    await expect(
      service.deleteCluster({
        clusterId: record.id,
        userId: faker.string.uuid(),
        requestId: faker.string.uuid(),
      }),
    ).rejects.toThrow(UnprocessableEntityException)
    expect(prisma.cluster.delete).not.toHaveBeenCalled()
  })

  it('rejects cluster deletion when environments are deployed', async () => {
    prisma.environment.findFirst.mockResolvedValue(makeEnvironment())

    await expect(
      service.deleteCluster({
        clusterId: faker.string.uuid(),
        userId: faker.string.uuid(),
        requestId: faker.string.uuid(),
      }),
    ).rejects.toThrow('Impossible de supprimer le cluster')
  })

  it('propagates upsert reconcile failure as 422', async () => {
    const record = makeClusterDetailsRecord()
    prisma.cluster.findUnique.mockResolvedValue(record)
    prisma.cluster.update.mockResolvedValue(record)
    prisma.zone.update.mockResolvedValue({
      id: faker.string.uuid(),
      slug: 'tz',
      label: 'test-zone',
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      argocdUrl: 'https://example.com',
    })
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(makeCluster())
    appEvents.emitClusterEvent.mockResolvedValue({ gitlab: { status: 'KO', message: 'boom', executionTime: 1, error: new Error('boom') } })

    await expect(service.updateCluster({ infos: 'x' }, record.id, 'u', 'r'))
      .rejects.toThrow(new UnprocessableEntityException('Echec des services à la mise à jour du cluster'))
  })

  it('keeps dedicated project links when an update omits projectIds', async () => {
    const record: Cluster & { projects: Project[] } = { ...makeClusterDetailsRecord({ privacy: 'dedicated' }), projects: [makeProject()] }
    prisma.cluster.findUnique.mockResolvedValue(record)
    prisma.cluster.update.mockResolvedValue(record)
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(record)

    await service.updateCluster({ infos: 'updated' }, record.id, 'u', 'r')

    // Only the field update ran: no per-project disconnect when the body omits
    // projectIds.
    expect(prisma.cluster.update).toHaveBeenCalledTimes(1)
  })

  it('detaches dedicated project links on an explicit empty projectIds', async () => {
    const record = makeClusterDetailsRecord({ privacy: 'dedicated' })
    const dbCluster: Cluster & { projects: Project[] } = { ...record, projects: [makeProject({ id: 'project-1' })] }
    prisma.cluster.findUnique.mockResolvedValue(record)
    prisma.cluster.update.mockResolvedValue(record)
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(dbCluster)

    await service.updateCluster({ infos: 'updated', projectIds: [] }, record.id, 'u', 'r')

    expect(prisma.cluster.update).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ projects: { disconnect: { id: 'project-1' } } }),
    }))
  })

  it('detaches all projects when an update flips the cluster to public', async () => {
    const record = makeClusterDetailsRecord({ privacy: 'dedicated' })
    const publicRecord: ClusterDetailsRecord = { ...record, privacy: 'public' }
    const dbCluster: Cluster & { projects: Project[] } = { ...record, projects: [makeProject({ id: 'project-1' }), makeProject({ id: 'project-2' })] }
    prisma.cluster.findUnique.mockResolvedValue(record)
    prisma.cluster.update.mockResolvedValueOnce(publicRecord)
    prisma.cluster.findUniqueOrThrow.mockResolvedValue(dbCluster)

    await service.updateCluster({ privacy: 'public' }, record.id, 'u', 'r')

    expect(prisma.cluster.update).toHaveBeenCalledTimes(3)
    expect(prisma.cluster.update).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ projects: { disconnect: { id: 'project-2' } } }),
    }))
  })
})
