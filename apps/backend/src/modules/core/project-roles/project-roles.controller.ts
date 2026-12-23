import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { projectRoleContract } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { ProjectRolesService } from './project-roles.service'

@Controller('api/v1/projects')
@ApiTags('project-roles')
@UseGuards(ProjectGuard)
export class ProjectRolesController {
  constructor(
    @Inject(ProjectRolesService) private readonly projectRoles: ProjectRolesService,
  ) {}

  @Get('/:projectId/roles')
  @RequireProjectPermission('ListRoles')
  @ApiOperation({ summary: 'Liste les rôles d un projet', operationId: 'ProjectsRoles.listProjectRoles' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('RoleSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async list(
    @Project() project: ProjectContext,
  ) {
    return this.projectRoles.list(project.id)
  }

  @Post('/:projectId/roles')
  @HttpCode(HttpStatus.CREATED)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageRoles')
  @ApiOperation({ summary: 'Crée un rôle de projet', operationId: 'ProjectsRoles.createProjectRole' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiCreatedResponse({ schema: { type: 'array', items: apiRef('RoleSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(projectRoleContract.createProjectRole.body)) body: typeof projectRoleContract.createProjectRole.body._type,
    @Project() project: ProjectContext,
  ) {
    return this.projectRoles.create(project.id, body)
  }

  @Patch('/:projectId/roles')
  @HttpCode(HttpStatus.OK)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageRoles')
  @ApiOperation({ summary: 'Met à jour les rôles d un projet', operationId: 'ProjectsRoles.patchProjectRoles' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('RoleSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async update(
    @Body(new ZodValidationPipe(projectRoleContract.patchProjectRoles.body)) body: typeof projectRoleContract.patchProjectRoles.body._type,
    @Project() project: ProjectContext,
  ) {
    return this.projectRoles.update(project.id, body)
  }

  @Get('/:projectId/roles/member-counts')
  @RequireProjectPermission('ListRoles')
  @ApiOperation({ summary: 'Compte les membres par rôle d un projet', operationId: 'ProjectsRoles.projectRoleMemberCounts' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ description: 'Nombre de membres par rôle' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async countMembers(
    @Project() project: ProjectContext,
  ) {
    return this.projectRoles.countMembers(project.id)
  }

  @Delete('/:projectId/roles/:roleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageRoles')
  @ApiOperation({ summary: 'Supprime un rôle de projet', operationId: 'ProjectsRoles.deleteProjectRole' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiParam({ name: 'roleId', required: true, description: 'Identifiant du rôle' })
  @ApiNoContentResponse({ description: 'Rôle supprimé' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async delete(
    @Param('roleId') roleId: string,
    @Project() _project: ProjectContext,
  ): Promise<void> {
    return this.projectRoles.delete(roleId)
  }
}
