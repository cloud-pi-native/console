import type { AllUsers, LettersQuery, MatchingUsers, PatchUsers, PatchUsersBody } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { z } from 'zod'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { AllUsersQuerySchema, MatchingUsersQuerySchema, PatchUsersBodySchema } from '@cpn-console/shared'
import { Body, Controller, Get, Inject, Patch, Query, Req, UseGuards } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { UserService } from './user.service'
import { toContractUser } from './user.utils'

@Controller('api/v1/users')
@ApiTags('users')
export class UserController {
  constructor(@Inject(UserService) private readonly userService: UserService) {}

  @Get()
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageUsers')
  @ApiOperation({ summary: 'Liste tous les utilisateurs', operationId: 'Users.getAllUsers' })
  @ApiQuery({ name: 'query', required: false, description: 'Filtre sur les utilisateurs' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('UserSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getAllUsers(
    @Query(new ZodValidationPipe(AllUsersQuerySchema)) query: z.infer<typeof AllUsersQuerySchema>,
  ): Promise<AllUsers> {
    const users = await this.userService.getAllUsers(query)
    return users.map(toContractUser)
  }

  @Get('matching')
  @ApiOperation({ summary: 'Recherche des utilisateurs correspondant à une saisie', operationId: 'Users.getMatchingUsers' })
  @ApiQuery({ name: 'letters', required: true, description: 'Lettres de recherche' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('UserSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getMatchingUsers(
    @Query(new ZodValidationPipe(MatchingUsersQuerySchema)) query: LettersQuery,
  ): Promise<MatchingUsers> {
    const users = await this.userService.getMatchingUsers(query)
    return users.map(toContractUser)
  }

  @Patch()
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageUsers')
  @ApiOperation({ summary: 'Met à jour les utilisateurs', operationId: 'Users.patchUsers' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('UserSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 422, description: 'Entité non traitable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async patchUsers(
    @Body(new ZodValidationPipe(PatchUsersBodySchema)) users: PatchUsersBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<PatchUsers> {
    const updatedUsers = await this.userService.patchUsers(users, user.userId, request.id)
    return updatedUsers.map(toContractUser)
  }
}
