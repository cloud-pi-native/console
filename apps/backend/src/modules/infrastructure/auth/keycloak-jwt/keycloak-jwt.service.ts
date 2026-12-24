import type { Prisma } from '@prisma/client'
import type { FastifyRequest } from 'fastify'
import type { IncomingHttpHeaders } from 'node:http'
import type { UserContext } from '../auth-user.decorator'
import type { AuthProvider, AuthRequirements } from '../auth.utils'
import type { UserRecord } from './keycloak-jwt-queries.utils'
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { z } from 'zod'
import { PrismaService } from '../../database/prisma.service'
import { listMatchingAdminRoles, makeUserSelect, upsertUser } from './keycloak-jwt-queries.utils'

const KeycloakPayloadSchema = z.object({
  sub: z.string(),
  email: z.string().optional().default(''),
  given_name: z.string().optional().default(''),
  family_name: z.string().optional().default(''),
  groups: z.array(z.string()).optional().default([]),
})

type KeycloakPayload = z.infer<typeof KeycloakPayloadSchema>

@Injectable()
export class KeycloakJwtService implements AuthProvider {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwtService: JwtService,
  ) {}

  async authenticate(
    request: FastifyRequest,
    requirements?: AuthRequirements,
  ): Promise<UserContext | undefined> {
    return this.authenticateHeaders(request.headers, requirements)
  }

  async authenticateHeaders(
    headers: IncomingHttpHeaders,
    requirements?: AuthRequirements,
  ): Promise<UserContext | undefined> {
    const authHeader = headers.authorization
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return undefined
    }

    const payload = await this.verifyToken(authHeader.slice(7))
    return this.validatePayload(payload, requirements)
  }

  private async verifyToken(jwt: string): Promise<KeycloakPayload> {
    try {
      return KeycloakPayloadSchema.parse(await this.jwtService.verifyAsync(jwt))
    } catch (error) {
      throw new UnauthorizedException(
        error instanceof Error ? error.message : 'Authentication failed',
      )
    }
  }

  async validatePayload(
    payload: KeycloakPayload,
    requirements?: AuthRequirements,
  ): Promise<UserContext> {
    return this.prisma.$transaction(async (tx) => {
      const user = await upsertUser(tx, payload, makeUserSelect(requirements))
      const adminContext = await this.maybeAdminContext(tx, payload, user.adminRoleIds ?? [], requirements)

      return {
        userId: payload.sub,
        adminPermissions: adminContext?.adminPermissions,
        adminRoleIds: adminContext?.adminRoleIds,
        userType: this.maybeUserType(user, requirements),
      }
    })
  }

  private async maybeAdminContext(tx: Prisma.TransactionClient, payload: KeycloakPayload, adminRoleIds: string[], requirements?: AuthRequirements) {
    if (!(requirements?.includeAdminRoleIds ?? true)) {
      return undefined
    }
    const matchingAdminRoles = await listMatchingAdminRoles(tx, payload.groups, adminRoleIds)
    const oidcRoleIds = matchingAdminRoles
      .filter(({ oidcGroup }) => oidcGroup && payload.groups.includes(oidcGroup))
      .map(({ id }) => id)
    return {
      adminPermissions: matchingAdminRoles.reduce((acc, curr) => acc | curr.permissions, 0n),
      adminRoleIds: [...new Set([...adminRoleIds, ...oidcRoleIds])],
    }
  }

  private maybeUserType(user: UserRecord, requirements?: AuthRequirements) {
    return requirements?.includeUserType ?? true ? user.type : undefined
  }
}
