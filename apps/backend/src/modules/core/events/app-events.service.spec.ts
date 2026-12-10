import type { ConfigType } from '@nestjs/config'
import type { EventEmitter2 as EventEmitter2Type } from '@nestjs/event-emitter'
import type { TestingModule } from '@nestjs/testing'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { faker } from '@faker-js/faker'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { Test } from '@nestjs/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { baseConfigFactory } from '../../../config/base.config'
import { PrismaService } from '../../infrastructure/database/prisma.service'
import { LogService } from '../log/log.service'
import { makeProject } from '../project/project-testing.utils'
import { makeAdminRoleEventPayload } from './app-events-testing.utils'
import { AppEventsService } from './app-events.service'

describe('appEventsService', () => {
  let module: TestingModule
  let service: AppEventsService
  let prisma: DeepMockProxy<PrismaService>
  let eventEmitter: DeepMockProxy<EventEmitter2Type>
  let logs: DeepMockProxy<LogService>
  let config: DeepMockProxy<ConfigType<typeof baseConfigFactory>>

  beforeEach(async () => {
    prisma = mockDeep<PrismaService>()
    eventEmitter = mockDeep<EventEmitter2>({ emitAsync: vi.fn().mockResolvedValue([]) })
    logs = mockDeep<LogService>()
    config = mockDeep<ConfigType<typeof baseConfigFactory>>({ appVersion: 'test-version' })

    module = await Test.createTestingModule({
      providers: [
        AppEventsService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: LogService, useValue: logs },
        { provide: baseConfigFactory.KEY, useValue: config },
      ],
    }).compile()

    service = module.get(AppEventsService)
  })

  afterEach(async () => {
    await module?.close()
  })

  it('loads the project by id, emits and logs the merged listener results', async () => {
    const project = makeProject()
    prisma.project.findUnique.mockResolvedValue(project)
    eventEmitter.emitAsync.mockResolvedValue([
      undefined, // listener not yet migrated to capturePluginResult
      { gitlab: { status: 'OK', message: 'Up to date', executionTime: 10 } },
      { argocd: { status: 'KO', message: 'Sync failed', executionTime: 20, error: new Error('Sync failed') } },
    ])

    const results = await service.emitProjectEvent('project.upsert', project.id, {
      action: 'Create Project',
      userId: 'user-id',
      requestId: 'request-id',
    })

    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('project.upsert', { projectId: project.id })
    expect(results).toEqual({
      gitlab: expect.objectContaining({ status: 'OK' }),
      argocd: expect.objectContaining({ status: 'KO' }),
    })
    expect(logs.addLog).toHaveBeenCalledWith({
      action: 'Create Project',
      userId: 'user-id',
      requestId: 'request-id',
      projectId: project.id,
      data: {
        args: { projectId: project.id },
        failed: ['argocd'],
        results: {
          gitlab: {
            status: { result: 'OK', message: 'Up to date' },
            executionTime: { main: 10 },
          },
          argocd: {
            status: { result: 'KO', message: 'Sync failed' },
            executionTime: { main: 20 },
            error: expect.stringContaining('"message":"Sync failed"'),
          },
        },
        totalExecutionTime: expect.any(Number),
        messageResume: 'Errors:\nargocd: Sync failed;',
      },
    })
  })

  it('marks the project as failed when a listener reports a KO result', async () => {
    const project = makeProject()
    eventEmitter.emitAsync.mockResolvedValue([
      { argocd: { status: 'KO', message: 'Sync failed', executionTime: 20, error: new Error('Sync failed') } },
    ])

    await service.emitProjectEvent('project.upsert', project.id, { action: 'Update Project' })

    expect(prisma.project.updateMany).toHaveBeenCalledWith({
      where: { id: project.id, status: { not: 'archived' } },
      data: { status: 'failed' },
    })
  })

  it('marks the project as created with the provisioning version after a successful upsert', async () => {
    const project = makeProject()
    eventEmitter.emitAsync.mockResolvedValue([
      { gitlab: { status: 'OK', message: 'Up to date', executionTime: 10 } },
    ])

    await service.emitProjectEvent('project.upsert', project.id, { action: 'Create Project' })

    expect(prisma.project.update).toHaveBeenCalledWith({
      where: { id: project.id },
      data: { status: 'created', lastSuccessProvisionningVersion: 'test-version' },
    })
  })

  it('does not overwrite an archived project when a replayed delete reports a stale KO', async () => {
    const project = makeProject({ status: 'archived' })
    eventEmitter.emitAsync.mockResolvedValue([
      { keycloak: { status: 'KO', message: 'unknown_error', executionTime: 20, error: new Error('unknown_error') } },
    ])

    await service.emitProjectEvent('project.delete', project.id, { action: 'Delete all project resources' })

    expect(prisma.project.updateMany).toHaveBeenCalledWith({
      where: { id: project.id, status: { not: 'archived' } },
      data: { status: 'failed' },
    })
  })

  it('does not touch the project status after a successful delete', async () => {
    const project = makeProject()
    eventEmitter.emitAsync.mockResolvedValue([
      { gitlab: { status: 'OK', message: 'Up to date', executionTime: 10 } },
    ])

    await service.emitProjectEvent('project.delete', project.id, { action: 'Delete all project resources' })

    expect(prisma.project.update).not.toHaveBeenCalled()
  })

  it('uses a provided project snapshot without fetching it again', async () => {
    const project = makeProject()

    await service.emitProjectEvent('project.delete', project.id, { action: 'Delete all project resources' })

    expect(prisma.project.findUnique).not.toHaveBeenCalled()
    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('project.delete', { projectId: project.id })
  })

  it('defaults the log userId and requestId to null', async () => {
    const project = makeProject()

    await service.emitProjectEvent('project.upsert', project.id, { action: 'Update Project' })

    expect(logs.addLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'Update Project',
      userId: null,
      requestId: null,
    }))
  })

  it('emits by id without loading the project row: listeners own the refetch and skip when it is gone', async () => {
    const results = await service.emitProjectEvent('project.upsert', 'missing-id', { action: 'Update Project' })

    expect(prisma.project.findUnique).not.toHaveBeenCalled()
    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('project.upsert', { projectId: 'missing-id' })
    expect(results).toEqual({})
  })

  it('logs the trimmed logPayload instead of the full payload when provided', async () => {
    eventEmitter.emitAsync.mockResolvedValue([])
    await service.emitAdminRoleEvent('adminRole.upsert', { id: 'role-id', members: [{ id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B' }] } as never, { action: 'Update Users' }, { id: 'role-id', memberCount: 1 })

    expect(logs.addLog).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ args: { id: 'role-id', memberCount: 1 } }),
    }))
    const logged = (logs.addLog as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(JSON.stringify(logged.data)).not.toContain('a@b.c')
  })

  it('emits and logs project member events with their payload as args', async () => {
    const payload = { projectId: 'project-id', userId: 'user-id' }

    await service.emitProjectMemberEvent('projectMember.upsert', payload, { action: 'Add Project Member' })

    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('projectMember.upsert', payload)
    expect(logs.addLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'Add Project Member',
      projectId: 'project-id',
      data: expect.objectContaining({ args: payload }),
    }))
  })

  it('emits and logs zone events with the event-log data shape and no project id', async () => {
    const payload = { id: faker.string.uuid(), slug: faker.string.alpha({ length: 6, casing: 'lower' }) }
    eventEmitter.emitAsync.mockResolvedValue([
      { vault: { status: 'KO', message: 'Vault unreachable', executionTime: 5, error: new Error('boom') } },
    ])

    const results = await service.emitZoneEvent('zone.delete', payload, { action: 'Delete zone', userId: 'user-id', requestId: 'request-id' })

    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('zone.delete', payload)
    expect(results.vault?.status).toEqual('KO')
    expect(logs.addLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'Delete zone',
      projectId: null,
      data: expect.objectContaining({
        args: payload,
        failed: ['vault'],
        results: { vault: expect.objectContaining({ status: expect.objectContaining({ result: 'KO' }) }) },
        messageResume: expect.stringContaining('vault'),
      }),
    }))
  })

  it('emits and logs adminRole events with the merged listener results and no project id', async () => {
    const roleId = faker.string.uuid()
    const userId = faker.string.uuid()
    const requestId = faker.string.uuid()
    eventEmitter.emitAsync.mockResolvedValue([
      { keycloak: { status: 'OK', message: 'Synced', executionTime: 10 } },
      { gitlab: { status: 'KO', message: 'Flag update failed', executionTime: 20, error: new Error('boom') } },
    ])

    const results = await service.emitAdminRoleEvent('adminRole.upsert', makeAdminRoleEventPayload({ id: roleId }), { action: 'Create Admin Role', userId, requestId })

    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('adminRole.upsert', { id: roleId })
    expect(results).toEqual({
      keycloak: expect.objectContaining({ status: 'OK' }),
      gitlab: expect.objectContaining({ status: 'KO' }),
    })
    expect(logs.addLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'Create Admin Role',
      userId,
      requestId,
      projectId: null,
      data: expect.objectContaining({
        args: { id: roleId },
        failed: ['gitlab'],
        messageResume: expect.stringContaining('gitlab'),
      }),
    }))
  })

  it('emits and logs adminRole.delete the same way', async () => {
    const payload = makeAdminRoleEventPayload()
    eventEmitter.emitAsync.mockResolvedValue([])

    const results = await service.emitAdminRoleEvent('adminRole.delete', payload, { action: 'Delete Admin Role' })

    expect(eventEmitter.emitAsync).toHaveBeenCalledWith('adminRole.delete', { id: payload.id })
    expect(results).toEqual({})
    expect(logs.addLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'Delete Admin Role',
      projectId: null,
    }))
  })
})
