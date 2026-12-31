import type { AdminToken, Prisma, User } from '@prisma/client'
import type { AuthRequirements } from '../auth.utils'
import { UnauthorizedException } from '@nestjs/common'

export type AuthToken
  = | { kind: 'admin', userId: string, permissions: bigint, userType?: User['type'] }
    | { kind: 'personal', userId: string, ownerAdminRoleIds?: string[], userType?: User['type'] }

// No return annotation on the select builders: the widened Prisma type would hide a
// missing field from the callers, which validate the status and expiration date.
export function makeAdminTokenSelect(requirements?: AuthRequirements) {
  const includeAdminRoleIds = requirements?.includeAdminRoleIds ?? false
  const includeUserType = requirements?.includeUserType ?? false

  return {
    id: true,
    name: true,
    status: true,
    expirationDate: true,
    permissions: true,
    owner: {
      select: {
        id: true,
        ...(includeAdminRoleIds ? { adminRoleIds: true } : {}),
        ...(includeUserType ? { type: true } : {}),
        ...(includeAdminRoleIds && includeUserType ? { adminRoleIds: true, type: true } : {}),
      },
    },
  } satisfies Prisma.AdminTokenSelect
}

export function makePersonalAccessTokenSelect(requirements?: AuthRequirements) {
  const includeAdminRoleIds = requirements?.includeAdminRoleIds ?? false
  const includeUserType = requirements?.includeUserType ?? false

  return {
    id: true,
    name: true,
    status: true,
    expirationDate: true,
    owner: {
      select: {
        id: true,
        ...(includeAdminRoleIds ? { adminRoleIds: true } : {}),
        ...(includeUserType ? { type: true } : {}),
        ...(includeAdminRoleIds && includeUserType ? { adminRoleIds: true, type: true } : {}),
      },
    },
  } satisfies Prisma.PersonalAccessTokenSelect
}

export interface PersonalAccessTokenWithOwner {
  id: string
  status: AdminToken['status']
  expirationDate: Date | null
  owner: {
    id: string
    adminRoleIds?: string[] | null
    type?: User['type'] | null
  }
}

export interface AdminTokenWithOwner {
  id: string
  status: AdminToken['status']
  expirationDate: Date | null
  owner: {
    id: string
    adminRoleIds?: string[] | null
    type?: User['type'] | null
  }
}

export type Token = PersonalAccessTokenWithOwner | AdminTokenWithOwner

export function validateToken(token: Token): void {
  if (token.expirationDate && token.expirationDate < new Date()) {
    throw new UnauthorizedException(`Token expired: ${token.expirationDate}`)
  }

  if (token.status === 'revoked') {
    throw new UnauthorizedException('Token revoked')
  }
}
