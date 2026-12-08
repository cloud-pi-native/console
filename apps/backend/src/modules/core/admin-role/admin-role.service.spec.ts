import type { PrismaService } from '../../infrastructure/database/prisma.service'
import type { AppEventsService } from '../events/app-events.service'
import { adminRoleContract } from '@cpn-console/shared'
import { faker } from '@faker-js/faker'
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { makeUser } from '../project/project-testing.utils'
import {
  makeAdminRole,
  makeCreateAdminRoleBody,
  makePatchAdminRoleBody,
} from './admin-role-testing.utils'
import { AdminRoleService } from './admin-role.service'

describe('adminRoleService', () => {
  let prisma: ReturnType<typeof mockDeep<PrismaService>>
  let appEvents: ReturnType<typeof mockDeep<AppEventsService>>

  beforeEach(() => {
    vi.clearAllMocks()
    prisma = mockDeep<PrismaService>()
    appEvents = mockDeep<AppEventsService>()
    appEvents.emitAdminRoleEvent.mockResolvedValue({})
  })

  const context = { userId: faker.string.uuid(), requestId: faker.string.uuid() }

  it('creates a role at the next position and returns the refreshed role list', async () => {
    const newRoleName = faker.word.sample()
    const existingRole = makeAdminRole({
      position: 5,
      permissions: 4n,
      type: 'managed',
    })

    const createdRole = makeAdminRole({
      ...existingRole,
      name: newRoleName,
      position: 6,
      permissions: 0n,
    })

    prisma.adminRole.findFirst.mockResolvedValue(existingRole)
    prisma.adminRole.create.mockResolvedValue(createdRole)
    prisma.adminRole.findUnique.mockResolvedValue(createdRole)
    prisma.adminRole.findMany.mockResolvedValue([createdRole])
    prisma.user.findMany.mockResolvedValue([])
    prisma.$transaction.mockImplementation(async callback => callback(prisma))

    const createBody = makeCreateAdminRoleBody({ name: newRoleName })
    const service = new AdminRoleService(prisma, appEvents)
    const result = await service.create(createBody, context.userId, context.requestId)

    expect(result).toEqual([
      expect.objectContaining({
        id: existingRole.id,
        permissions: '0',
        position: 6,
      }),
    ])
    expect(prisma.adminRole.create).toHaveBeenCalledWith({
      data: {
        name: newRoleName,
        permissions: 0n,
        position: 6,
      },
      select: {
        id: true,
        name: true,
        oidcGroup: true,
        permissions: true,
        position: true,
        type: true,
      },
    })
    expect(appEvents.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', { id: existingRole.id }, {
      action: 'Create Admin Role',
      ...context,
    })
  })

  it('patch does not throw on coherent positions and emits upsert per role', async () => {
    const roleA = makeAdminRole({ position: 1 })
    const roleB = makeAdminRole({ position: 2 })
    const patchedA = makePatchAdminRoleBody(roleA, { name: faker.word.sample() })
    const patchedB = makePatchAdminRoleBody(roleB, { name: faker.word.sample() })

    prisma.adminRole.findMany.mockResolvedValue([roleA, roleB])
    prisma.adminRole.findFirst.mockResolvedValueOnce(roleA).mockResolvedValueOnce(roleB)
    prisma.user.findMany.mockResolvedValue([])
    prisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prisma))

    const service = new AdminRoleService(prisma, appEvents)
    await expect(service.patch([patchedA, patchedB], context.userId, context.requestId)).resolves.toBeDefined()
    expect(appEvents.emitAdminRoleEvent).toHaveBeenCalledTimes(2)
    expect(appEvents.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', { id: roleA.id }, {
      action: 'Update Admin Role',
      ...context,
    })
  })

  it('patch emits every role before surfacing a captured KO as 422', async () => {
    const roleA = makeAdminRole({ position: 1 })
    const roleB = makeAdminRole({ position: 2 })
    const patchedA = makePatchAdminRoleBody(roleA, { name: faker.word.sample() })
    const patchedB = makePatchAdminRoleBody(roleB, { name: faker.word.sample() })

    prisma.adminRole.findMany.mockResolvedValue([roleA, roleB])
    prisma.adminRole.findFirst.mockResolvedValueOnce(roleA).mockResolvedValueOnce(roleB)
    prisma.user.findMany.mockResolvedValue([])
    prisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prisma))
    appEvents.emitAdminRoleEvent
      .mockResolvedValueOnce({ gitlab: { status: 'KO', message: 'Flag update failed', executionTime: 20, error: new Error('boom') } })
      .mockResolvedValueOnce({})

    const service = new AdminRoleService(prisma, appEvents)
    await expect(service.patch([patchedA, patchedB], context.userId, context.requestId)).rejects.toBeInstanceOf(UnprocessableEntityException)
    expect(appEvents.emitAdminRoleEvent).toHaveBeenCalledTimes(2)
  })

  it('counts members per managed role, ignoring OIDC role ids', async () => {
    const managedRole = makeAdminRole({ oidcGroup: '' })
    const otherManagedRole = makeAdminRole({ oidcGroup: '' })
    const oidcRole = makeAdminRole({ oidcGroup: faker.string.uuid() })

    prisma.adminRole.findMany.mockResolvedValue([managedRole, otherManagedRole])
    prisma.user.findMany.mockResolvedValue([
      makeUser({ adminRoleIds: [managedRole.id, oidcRole.id] }),
      makeUser({ adminRoleIds: [managedRole.id, otherManagedRole.id] }),
    ])
    prisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(prisma))

    const service = new AdminRoleService(prisma, appEvents)
    const counts = await service.memberCounts()

    expect(counts).toEqual({ [managedRole.id]: 2, [otherManagedRole.id]: 1 })
    expect(Object.values(counts).every(Number.isFinite)).toBe(true)
    expect(adminRoleContract.adminRoleMemberCounts.responses[200].safeParse(counts).success).toBe(true)
  })

  it('delete rejects an unknown role without emitting adminRole.delete', async () => {
    prisma.adminRole.findUnique.mockResolvedValue(null)

    const service = new AdminRoleService(prisma, appEvents)

    await expect(service.delete(faker.string.uuid(), context.userId, context.requestId)).rejects.toBeInstanceOf(NotFoundException)
    expect(appEvents.emitAdminRoleEvent).not.toHaveBeenCalled()
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })

  it('delete surfaces a captured KO as 422 and aborts the deletion', async () => {
    const roleId = faker.string.uuid()
    prisma.adminRole.findUnique.mockResolvedValue({ id: roleId })
    appEvents.emitAdminRoleEvent.mockResolvedValue({
      gitlab: { status: 'KO', message: 'Flag update failed', executionTime: 20, error: new Error('boom') },
    })

    const service = new AdminRoleService(prisma, appEvents)

    await expect(service.delete(roleId, context.userId, context.requestId)).rejects.toBeInstanceOf(UnprocessableEntityException)
    expect(appEvents.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.delete', { id: roleId }, {
      action: 'Delete Admin Role',
      ...context,
    })
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })

  it('create surfaces a captured KO on adminRole.upsert as 422', async () => {
    prisma.adminRole.findFirst.mockResolvedValue(makeAdminRole({ position: 1 }))
    prisma.adminRole.create.mockResolvedValue(makeAdminRole({ position: 2 }))
    prisma.$transaction.mockImplementation(async cb => cb(prisma))
    appEvents.emitAdminRoleEvent.mockResolvedValue({
      keycloak: { status: 'KO', message: 'Group sync failed', executionTime: 20, error: new Error('boom') },
    })

    const service = new AdminRoleService(prisma, appEvents)

    await expect(service.create(makeCreateAdminRoleBody(), context.userId, context.requestId))
      .rejects.toBeInstanceOf(UnprocessableEntityException)
    expect(appEvents.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', expect.objectContaining({ id: expect.any(String) }), {
      action: 'Create Admin Role',
      ...context,
    })
  })
})
