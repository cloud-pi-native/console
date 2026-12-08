import type { Prisma } from '@prisma/client'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { BadRequestException, UnprocessableEntityException } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { PrismaService } from '../../infrastructure/database/prisma.service'
import { AppEventsService } from '../events/app-events.service'
import { makeAdminRole, makeUser } from './user-testing.utils'
import { UserService } from './user.service'

describe('userService', () => {
  let service: UserService
  let prisma: DeepMockProxy<PrismaService>
  let events: DeepMockProxy<AppEventsService>

  beforeEach(async () => {
    prisma = mockDeep<PrismaService>()
    events = mockDeep<AppEventsService>()
    events.emitAdminRoleEvent.mockResolvedValue({})

    const moduleRef = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: PrismaService, useValue: prisma },
        { provide: AppEventsService, useValue: events },
      ],
    }).compile()

    service = moduleRef.get(UserService)
  })

  it('lists all users with the query filters', async () => {
    const users = [makeUser(), makeUser()]
    prisma.user.findMany.mockResolvedValue(users)

    const result = await service.getAllUsers({})

    expect(result).toEqual(users)
    expect(prisma.user.findMany).toHaveBeenCalled()
  })

  it('filters users by admin roles', async () => {
    prisma.adminRole.findMany.mockResolvedValue([makeAdminRole({ name: 'admin' })])
    prisma.user.findMany.mockResolvedValue([makeUser()])

    await service.getAllUsers({ adminRoles: ['admin'] })

    expect(prisma.adminRole.findMany).toHaveBeenCalled()
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: expect.any(Array) },
    }))
  })

  it('rejects an unknown admin role name with the legacy 400', async () => {
    prisma.adminRole.findMany.mockResolvedValue([])

    await expect(
      service.getAllUsers({ adminRoles: ['ghost-role'] }),
    ).rejects.toThrow(BadRequestException)

    await expect(
      service.getAllUsers({ adminRoles: ['ghost-role'] }),
    ).rejects.toThrow('Unable to find adminRole ghost-role')
  })

  it('returns matching users by letters, capped at 5 like the legacy query', async () => {
    const users = [makeUser()]
    prisma.user.findMany.mockResolvedValue(users)

    const result = await service.getMatchingUsers({ letters: 'joh' })

    expect(result).toHaveLength(1)
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 5,
      where: { AND: expect.arrayContaining([expect.objectContaining({ type: 'human' })]) },
    }))
  })

  it('patches users and emits the union of before and after admin roles', async () => {
    const user = makeUser({ adminRoleIds: ['role-0'] })
    prisma.user.findMany.mockImplementation(async (_args) => {
      return [_args.select?.adminRoleIds ? { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, adminRoleIds: ['role-0', 'role-1'] } : user]
    })
    prisma.adminRole.findMany.mockResolvedValue([
      makeAdminRole({ id: 'role-0', oidcGroup: 'group-0' }),
      makeAdminRole({ id: 'role-1', oidcGroup: 'group-1' }),
    ])
    const tx = mockDeep<Prisma.TransactionClient>()
    tx.user.update.mockResolvedValue(user)
    prisma.$transaction.mockImplementation(async cb => cb(tx))

    const result = await service.patchUsers([{ id: user.id, adminRoleIds: ['role-1'] }], 'user-id', 'request-id')

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { adminRoleIds: ['role-1'] },
    })
    expect(events.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', {
      id: 'role-0',
      oidcGroup: 'group-0',
      members: [{ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName }],
    }, { action: 'Update Users', userId: 'user-id', requestId: 'request-id' })
    expect(events.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', {
      id: 'role-1',
      oidcGroup: 'group-1',
      members: [{ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName }],
    }, { action: 'Update Users', userId: 'user-id', requestId: 'request-id' })
    expect(result).toHaveLength(1)
  })

  it('surfaces a captured KO on adminRole.upsert as 422', async () => {
    const user = makeUser({ adminRoleIds: ['role-0'] })
    prisma.user.findMany.mockResolvedValue([user])
    prisma.adminRole.findMany.mockResolvedValue([makeAdminRole({ id: 'role-0', oidcGroup: 'group-0' })])
    prisma.$transaction.mockImplementation(async cb => cb(mockDeep<Prisma.TransactionClient>()))
    events.emitAdminRoleEvent.mockResolvedValue({
      gitlab: { status: 'KO', message: 'Flag update failed', executionTime: 20, error: new Error('boom') },
    })

    await expect(
      service.patchUsers([{ id: user.id, adminRoleIds: ['role-0'] }], 'user-id', 'request-id'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
  })
})
