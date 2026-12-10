import type { Prisma } from '@prisma/client'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { faker } from '@faker-js/faker'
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
    const roleBefore = makeAdminRole({ oidcGroup: faker.string.uuid() })
    const roleAfter = makeAdminRole({ oidcGroup: faker.string.uuid() })
    const user = makeUser({ adminRoleIds: [roleBefore.id] })
    prisma.user.findMany.mockImplementation(async (_args) => {
      return [_args.select?.adminRoleIds ? { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, adminRoleIds: [roleBefore.id, roleAfter.id] } : user]
    })
    prisma.adminRole.findMany.mockResolvedValue([roleBefore, roleAfter])
    const tx = mockDeep<Prisma.TransactionClient>()
    tx.user.update.mockResolvedValue(user)
    prisma.$transaction.mockImplementation(async cb => cb(tx))

    const userId = faker.string.uuid()
    const requestId = faker.string.uuid()
    const result = await service.patchUsers([{ id: user.id, adminRoleIds: [roleAfter.id] }], userId, requestId)

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { adminRoleIds: [roleAfter.id] },
    })
    // The admin journal keeps a trimmed log payload (id + member count), not the full member profiles.
    expect(events.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', {
      id: roleBefore.id,
      oidcGroup: roleBefore.oidcGroup,
      members: [{ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName }],
    }, { action: 'Update Users', userId, requestId }, { id: roleBefore.id, memberCount: 1 })
    expect(events.emitAdminRoleEvent).toHaveBeenCalledWith('adminRole.upsert', {
      id: roleAfter.id,
      oidcGroup: roleAfter.oidcGroup,
      members: [{ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName }],
    }, { action: 'Update Users', userId, requestId }, { id: roleAfter.id, memberCount: 1 })
    expect(result).toHaveLength(1)
  })

  it('surfaces a captured KO on adminRole.upsert as 422', async () => {
    const role = makeAdminRole()
    const user = makeUser({ adminRoleIds: [role.id] })
    prisma.user.findMany.mockResolvedValue([user])
    prisma.adminRole.findMany.mockResolvedValue([role])
    prisma.$transaction.mockImplementation(async cb => cb(mockDeep<Prisma.TransactionClient>()))
    events.emitAdminRoleEvent.mockResolvedValue({
      gitlab: { status: 'KO', message: 'Flag update failed', executionTime: 20, error: new Error('boom') },
    })

    await expect(
      service.patchUsers([{ id: user.id, adminRoleIds: [role.id] }], faker.string.uuid(), faker.string.uuid()),
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
  })

  it('emits every impacted role before surfacing a captured KO as 422', async () => {
    const roleBefore = makeAdminRole({ oidcGroup: faker.string.uuid() })
    const roleAfter = makeAdminRole({ oidcGroup: faker.string.uuid() })
    const user = makeUser({ adminRoleIds: [roleBefore.id] })
    prisma.user.findMany.mockImplementation(async (_args) => {
      return [_args.select?.adminRoleIds ? { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, adminRoleIds: [roleBefore.id, roleAfter.id] } : user]
    })
    prisma.adminRole.findMany.mockResolvedValue([roleBefore, roleAfter])
    prisma.$transaction.mockImplementation(async cb => cb(mockDeep<Prisma.TransactionClient>()))
    events.emitAdminRoleEvent
      .mockResolvedValueOnce({ gitlab: { status: 'KO', message: 'Flag update failed', executionTime: 20, error: new Error('boom') } })
      .mockResolvedValueOnce({})

    await expect(
      service.patchUsers([{ id: user.id, adminRoleIds: [roleAfter.id] }], faker.string.uuid(), faker.string.uuid()),
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    expect(events.emitAdminRoleEvent).toHaveBeenCalledTimes(2)
  })
})
