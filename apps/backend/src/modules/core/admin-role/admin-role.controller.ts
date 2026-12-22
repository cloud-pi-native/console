import type { AdminRole } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { CreateAdminRoleBody, PatchAdminRolesBody } from './admin-role.utils'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { AdminRoleService } from './admin-role.service'
import { CreateAdminRoleBodySchema, PatchAdminRolesBodySchema } from './admin-role.utils'

@Controller('api/v1/admin/roles')
@ApiTags('admin-roles')
export class AdminRoleController {
  constructor(
    @Inject(AdminRoleService) private readonly adminRoleService: AdminRoleService,
  ) {}

  @Get('')
  @UseGuards(UserGuard)
  // TODO: ListRoles is intentionally not protected by admin permission because of
  // certain behaviours of the legacy client
  // @RequireAdminPermission('ListRoles')
  async listAdminRoles(): Promise<AdminRole[]> {
    return this.adminRoleService.list()
  }

  @Post('')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageRoles')
  async createAdminRole(
    @Body(new ZodValidationPipe(CreateAdminRoleBodySchema)) body: CreateAdminRoleBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<AdminRole[]> {
    return this.adminRoleService.create(body, user.userId, request.id)
  }

  @Patch('')
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageRoles')
  async patchAdminRoles(
    @Body(new ZodValidationPipe(PatchAdminRolesBodySchema)) body: PatchAdminRolesBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<AdminRole[]> {
    return this.adminRoleService.patch(body, user.userId, request.id)
  }

  @Get('member-counts')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageRoles')
  async adminRoleMemberCounts(): Promise<Record<string, number>> {
    return this.adminRoleService.memberCounts()
  }

  @Delete(':roleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageRoles')
  async deleteAdminRole(
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.adminRoleService.delete(roleId, user.userId, request.id)
  }
}
