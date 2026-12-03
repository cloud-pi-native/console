import type { Prisma } from '@prisma/client'
import { Inject, Injectable } from '@nestjs/common'
import { PrismaService } from '../../infrastructure/database/prisma.service'

export interface RekeyUserResult {
  id: string
  projectMemberships: { projectId: string }[]
}

export interface StoredUserWithChildren {
  id: string
  email: string
  firstName: string
  lastName: string
  adminRoleIds: string[]
  type: string
}

export const projectSelect = {
  id: true,
  slug: true,
  ownerId: true,
  everyonePerms: true,
  members: {
    select: {
      roleIds: true,
      user: {
        select: {
          id: true,
          email: true,
        },
      },
    },
  },
  roles: {
    select: {
      id: true,
      permissions: true,
      oidcGroup: true,
      type: true,
    },
  },
  environments: {
    select: {
      id: true,
      name: true,
    },
  },
  plugins: {
    select: {
      pluginName: true,
      key: true,
      value: true,
    },
  },
} satisfies Prisma.ProjectSelect

export type ProjectWithDetails = Prisma.ProjectGetPayload<{
  select: typeof projectSelect
}>

export const adminRoleSelect = {
  id: true,
  oidcGroup: true,
  type: true,
} satisfies Prisma.AdminRoleSelect

export type AdminRoleWithDetails = Prisma.AdminRoleGetPayload<{
  select: typeof adminRoleSelect
}>

export const userAdminRoleSelect = {
  id: true,
  adminRoleIds: true,
} satisfies Prisma.UserSelect

export type UserWithAdminRoles = Prisma.UserGetPayload<{
  select: typeof userAdminRoleSelect
}>

@Injectable()
export class KeycloakDatastoreService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getAllProjects(): Promise<ProjectWithDetails[]> {
    return this.prisma.project.findMany({
      select: projectSelect,
    })
  }

  async getProject(id: string): Promise<ProjectWithDetails | null> {
    return this.prisma.project.findUnique({
      where: { id },
      select: projectSelect,
    })
  }

  async getAllAdminRoles(): Promise<AdminRoleWithDetails[]> {
    return this.prisma.adminRole.findMany({
      select: adminRoleSelect,
    })
  }

  async getAdminRoleMembers(roleId: string): Promise<{ id: string }[]> {
    return this.prisma.user.findMany({
      where: { adminRoleIds: { has: roleId } },
      select: { id: true },
    })
  }

  async getAllUsersWithAdminRoleIds(): Promise<UserWithAdminRoles[]> {
    return this.prisma.user.findMany({
      select: userAdminRoleSelect,
    })
  }

  async getUserWithChildren(userId: string): Promise<StoredUserWithChildren | undefined> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        adminRoleIds: true,
        type: true,
      },
    })
    return user ?? undefined
  }

  /**
   * Re-keys a user onto a new Keycloak id in one transaction: FK children move
   * first (Logs, ApiKeys, PersonalAccessTokens, ProjectMembers, owned Projects),
   * then the parent row id swaps. Throws on a unique-constraint hit (new id
   * already used) — the caller lets the reconciliation error propagate.
   */
  async rekeyUser({ oldId, newId, email, firstName, lastName, adminRoleIds }: {
    oldId: string
    newId: string
    email: string
    firstName: string
    lastName: string
    adminRoleIds: string[]
  }): Promise<RekeyUserResult> {
    const memberships = await this.prisma.$transaction(async (tx) => {
      await tx.projectMembers.updateMany({
        where: { userId: oldId },
        data: { userId: newId },
      })
      await tx.log.updateMany({ where: { userId: oldId }, data: { userId: newId } })
      await tx.adminToken.updateMany({ where: { userId: oldId }, data: { userId: newId } })
      await tx.personalAccessToken.updateMany({ where: { userId: oldId }, data: { userId: newId } })
      await tx.project.updateMany({ where: { ownerId: oldId }, data: { ownerId: newId } })
      const updated = await tx.user.update({
        where: { id: oldId },
        data: { id: newId, email, firstName, lastName, adminRoleIds },
      })
      return {
        id: updated.id,
        projectMemberships: await tx.projectMembers.findMany({
          where: { userId: newId },
          select: { projectId: true },
        }),
      }
    })
    return memberships
  }
}
