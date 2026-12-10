import type { AllUsersQuerySchema, LettersQuery, PatchUsersBody } from '@cpn-console/shared'
import type { User } from '@prisma/client'
import type { z } from 'zod'
import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common'
import { PrismaService } from '../../infrastructure/database/prisma.service'
import { AppEventsService } from '../events/app-events.service'
import { getFailedPlugins } from '../plugin/plugin.utils'
import {
  buildAllUsersWhere,
  buildMatchingUsersWhere,
  getMatchingUsers,
  getUsers,
  patchUsers,
} from './user-queries.utils'

@Injectable()
export class UserService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppEventsService) private readonly appEvents: AppEventsService,
  ) {}

  async getAllUsers(query: z.infer<typeof AllUsersQuerySchema>): Promise<User[]> {
    const where = await buildAllUsersWhere(this.prisma, query)
    return getUsers(this.prisma, where)
  }

  async getMatchingUsers(
    query: LettersQuery,
  ): Promise<User[]> {
    const where = buildMatchingUsersWhere(query)
    return getMatchingUsers(this.prisma, where)
  }

  async patchUsers(
    users: PatchUsersBody,
    userId: string,
    requestId: string,
  ): Promise<User[]> {
    const usersBefore = await getUsers(this.prisma, { id: { in: users.map(({ id }) => id) } })
    await this.prisma.$transaction(tx => patchUsers(tx, users))
    await this.emitImpactedRoleEvents(users, usersBefore, userId, requestId)
    return getUsers(this.prisma, { id: { in: users.map(({ id }) => id) } })
  }

  private async emitImpactedRoleEvents(
    users: PatchUsersBody,
    usersBefore: User[],
    userId: string,
    requestId: string,
  ): Promise<void> {
    const impactedRoleIds = new Set<string>()
    for (const user of users) {
      usersBefore.find(({ id }) => id === user.id)?.adminRoleIds.forEach(roleId => impactedRoleIds.add(roleId))
      user.adminRoleIds?.forEach(roleId => impactedRoleIds.add(roleId))
    }
    const roles = await this.prisma.adminRole.findMany({
      where: { id: { in: [...impactedRoleIds] } },
      select: { id: true, oidcGroup: true },
    })
    const members = await this.prisma.user.findMany({
      where: { adminRoleIds: { hasSome: [...impactedRoleIds] } },
      select: { id: true, email: true, firstName: true, lastName: true, adminRoleIds: true },
    })
    const failedRoleIds: string[] = []
    for (const role of roles) {
      const roleMembers = members
        .filter(({ adminRoleIds }) => adminRoleIds.includes(role.id))
        .map(({ id, email, firstName, lastName }) => ({ id, email, firstName, lastName }))
      const results = await this.appEvents.emitAdminRoleEvent('adminRole.upsert', {
        id: role.id,
        oidcGroup: role.oidcGroup,
        members: roleMembers,
      }, { action: 'Update Users', userId, requestId }, { id: role.id, memberCount: roleMembers.length })

      if (getFailedPlugins(results).length) {
        failedRoleIds.push(role.id)
      }
    }
    if (failedRoleIds.length) {
      throw new UnprocessableEntityException('Echec des services lors de la mise à jour des utilisateurs')
    }
  }
}
