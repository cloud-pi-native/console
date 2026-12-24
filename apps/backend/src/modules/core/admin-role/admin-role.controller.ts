import type { AdminRole, CreateAdminRoleBody, PatchAdminRolesBody, RoleMemberCounts } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { AdminRoleSchema, CreateAdminRoleBodySchema, ErrorSchema, PatchAdminRolesBodySchema, RoleMemberCountsSchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Req, UnprocessableEntityException } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiUnprocessableEntityResponse } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { AdminRoleService } from './admin-role.service'

@Controller('api/v1/admin/roles')
export class AdminRoleController {
  constructor(
    @Inject(AdminRoleService) private readonly adminRoleService: AdminRoleService,
  ) {}

  @Get('')
  @ApiOperation({
    summary: 'Get admin roles',
    description: 'Get all admin roles.',
  })
  @ApiOkResponse({ standardSchema: AdminRoleSchema.array() })
  @RequireUser()
  // TODO: ListRoles is intentionally not protected by admin permission because of
  // certain behaviours of the legacy client
  // @RequireAdminPermission('ListRoles')
  async listAdminRoles(): Promise<AdminRole[]> {
    return this.adminRoleService.list()
  }

  @Post('')
  @ApiOperation({
    summary: 'Create admin role',
    description: 'Create a new admin role and return the updated list of admin roles.',
  })
  @ApiCreatedResponse({ standardSchema: AdminRoleSchema.array() })
  @ApiUnprocessableEntityResponse({
    description: 'Unprocessable Entity: an external service failed.',
    standardSchema: ErrorSchema,
    example: new UnprocessableEntityException('Echec des services lors de la création du rôle administrateur').getResponse(),
  })
  @HttpCode(HttpStatus.CREATED)
  @RequireUser()
  @RequireAdminPermission('ManageRoles')
  async createAdminRole(
    @Body({ schema: CreateAdminRoleBodySchema }) body: CreateAdminRoleBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<AdminRole[]> {
    return this.adminRoleService.create(body, user.userId, request.id)
  }

  @Patch('')
  @ApiOperation({
    summary: 'Update admin roles',
    description: 'Update several admin roles at once and return the updated list of admin roles.',
  })
  @ApiOkResponse({ standardSchema: AdminRoleSchema.array() })
  @ApiUnprocessableEntityResponse({
    description: 'Unprocessable Entity: an external service failed.',
    standardSchema: ErrorSchema,
    example: new UnprocessableEntityException('Echec des services lors de la mise à jour des rôles administrateurs').getResponse(),
  })
  @HttpCode(HttpStatus.OK)
  @RequireUser()
  @RequireAdminPermission('ManageRoles')
  async patchAdminRoles(
    @Body({ schema: PatchAdminRolesBodySchema }) body: PatchAdminRolesBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<AdminRole[]> {
    return this.adminRoleService.patch(body, user.userId, request.id)
  }

  @Get('member-counts')
  @ApiOperation({
    summary: 'Count admin role members',
    description: 'Get the number of members of each admin role, keyed by role ID.',
  })
  @ApiOkResponse({ standardSchema: RoleMemberCountsSchema })
  @RequireUser()
  @RequireAdminPermission('ManageRoles')
  async adminRoleMemberCounts(): Promise<RoleMemberCounts> {
    return this.adminRoleService.memberCounts()
  }

  @Delete(':roleId')
  @ApiOperation({
    summary: 'Delete admin role',
    description: 'Delete an admin role by its ID.',
  })
  @ApiParam({ name: 'roleId', type: String, format: 'uuid', description: 'ID of the role.' })
  @ApiNoContentResponse()
  @ApiUnprocessableEntityResponse({
    description: 'Unprocessable Entity: an external service failed.',
    standardSchema: ErrorSchema,
    example: new UnprocessableEntityException('Echec des services lors de la suppression du rôle administrateur').getResponse(),
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireUser()
  @RequireAdminPermission('ManageRoles')
  async deleteAdminRole(
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.adminRoleService.delete(roleId, user.userId, request.id)
  }
}
