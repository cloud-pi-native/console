import type { AdminRole } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { CreateAdminRoleBody, PatchAdminRolesBody } from './admin-role.utils'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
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
  @ApiOperation({ summary: 'Liste les rôles d administration', operationId: 'AdminRoles.listAdminRoles' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('RoleSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async listAdminRoles(): Promise<AdminRole[]> {
    return this.adminRoleService.list()
  }

  @Post('')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageRoles')
  @ApiOperation({ summary: 'Crée un rôle d administration', operationId: 'AdminRoles.createAdminRole' })
  @ApiCreatedResponse({ schema: { type: 'array', items: apiRef('RoleSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 422, description: 'Entité non traitable', schema: apiRef('ErrorSchema') })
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
  @ApiOperation({ summary: 'Met à jour les rôles d administration', operationId: 'AdminRoles.patchAdminRoles' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('RoleSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 422, description: 'Entité non traitable', schema: apiRef('ErrorSchema') })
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
  @ApiOperation({ summary: 'Compte les membres par rôle d administration', operationId: 'AdminRoles.adminRoleMemberCounts' })
  @ApiOkResponse({ description: 'Nombre de membres par rôle' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async adminRoleMemberCounts(): Promise<Record<string, number>> {
    return this.adminRoleService.memberCounts()
  }

  @Delete(':roleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageRoles')
  @ApiOperation({ summary: 'Supprime un rôle d administration', operationId: 'AdminRoles.deleteAdminRole' })
  @ApiParam({ name: 'roleId', required: true, description: 'Identifiant du rôle' })
  @ApiNoContentResponse({ description: 'Rôle supprimé' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 422, description: 'Entité non traitable', schema: apiRef('ErrorSchema') })
  async deleteAdminRole(
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.adminRoleService.delete(roleId, user.userId, request.id)
  }
}
