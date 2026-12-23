import type { PermissionTarget, PluginsUpdateBody } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { AdminAuthorized, projectServiceContract } from '@cpn-console/shared'
import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Post, Query, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { ProjectServicesService } from './project-services.service'

@Controller('api/v1/projects/:projectId/services')
@ApiTags('project-services')
@UseGuards(ProjectGuard)
export class ProjectServicesController {
  constructor(
    @Inject(ProjectServicesService) private readonly projectServices: ProjectServicesService,
  ) {}

  @Get()
  @RequireProjectPermission('ListEnvironments')
  @ApiOperation({ summary: 'Liste les services d un projet', operationId: 'ProjectServices.getServices' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiQuery({ name: 'permissionTarget', required: true, description: 'Cible des permissions' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ServiceSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async get(
    @Query(new ZodValidationPipe(projectServiceContract.getServices.query)) query: { permissionTarget: PermissionTarget },
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
  ) {
    if (query.permissionTarget === 'admin' && !AdminAuthorized.Manage(user.adminPermissions ?? 0n)) {
      throw new ForbiddenException('Vous ne pouvez pas demander les paramètres admin')
    }

    return this.projectServices.get(project.id, query.permissionTarget)
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireProjectPermission('ManageEnvironments')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @ApiOperation({ summary: 'Met à jour les services d un projet', operationId: 'ProjectServices.updateProjectServices' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiNoContentResponse({ description: 'Services mis à jour' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async update(
    @Body(new ZodValidationPipe(projectServiceContract.updateProjectServices.body)) body: PluginsUpdateBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
  ): Promise<void> {
    const allowedRoles: Array<'user' | 'admin'> = AdminAuthorized.Manage(user.adminPermissions ?? 0n) ? ['user', 'admin'] : ['user']
    await this.projectServices.update(project.id, body, allowedRoles)
  }
}
