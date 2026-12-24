import type { GetAllUsersQuery, GetMatchingUsersQuery, PatchUsersBody, User } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { ErrorSchema, GetAllUsersQuerySchema, GetMatchingUsersQuerySchema, PatchUsersBodySchema, UserSchema } from '@cpn-console/shared'
import { Body, Controller, Get, Inject, Patch, Query, Req, UnprocessableEntityException } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiUnprocessableEntityResponse } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { UserService } from './user.service'
import { toContractUser } from './user.utils'

@Controller('api/v1/users')
export class UserController {
  constructor(@Inject(UserService) private readonly userService: UserService) {}

  @Get()
  @ApiOperation({
    summary: 'Get all users',
    description: 'Get all users.',
  })
  @ApiOkResponse({ standardSchema: UserSchema.array() })
  @RequireUser()
  @RequireAdminPermission('ManageUsers')
  async getAllUsers(
    @Query({ schema: GetAllUsersQuerySchema }) query: GetAllUsersQuery,
  ): Promise<User[]> {
    const users = await this.userService.getAllUsers(query)
    return users.map(toContractUser)
  }

  @Get('matching')
  @ApiOperation({
    summary: 'Get users by letters matching',
    description: 'Retrieved users by letters matching.',
  })
  @ApiOkResponse({ standardSchema: UserSchema.array() })
  @RequireUser()
  async getMatchingUsers(
    @Query({ schema: GetMatchingUsersQuerySchema }) query: GetMatchingUsersQuery,
  ): Promise<User[]> {
    const users = await this.userService.getMatchingUsers(query)
    return users.map(toContractUser)
  }

  @Patch()
  @ApiOperation({
    summary: 'Patch users',
    description: 'Update user admin role.',
  })
  @ApiOkResponse({ standardSchema: UserSchema.array() })
  @ApiUnprocessableEntityResponse({
    description: 'Unprocessable Entity: an external service failed.',
    standardSchema: ErrorSchema,
    example: new UnprocessableEntityException('Echec des services lors de la mise à jour des utilisateurs').getResponse(),
  })
  @RequireUser()
  @RequireAdminPermission('ManageUsers')
  async patchUsers(
    @Body({ schema: PatchUsersBodySchema }) body: PatchUsersBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<User[]> {
    const updatedUsers = await this.userService.patchUsers(body, user.userId, request.id)
    return updatedUsers.map(toContractUser)
  }
}
