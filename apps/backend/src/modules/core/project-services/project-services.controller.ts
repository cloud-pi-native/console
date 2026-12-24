import type { GetServicesQuery, ProjectService, UpdatePluginsConfigBody } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { AdminAuthorized, GetServicesQuerySchema, ServiceSchema, UpdatePluginsConfigBodySchema } from '@cpn-console/shared'
import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Post, Query } from '@nestjs/common'
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { ProjectServicesService } from './project-services.service'

@ApiParam({ name: 'projectId', type: String, description: 'ID or slug of the project.' })
@Controller('api/v1/projects/:projectId/services')
@RequireProject()
export class ProjectServicesController {
  constructor(
    @Inject(ProjectServicesService) private readonly projectServices: ProjectServicesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get Project\'s services',
    description: 'Get all informations about services related to a project.',
  })
  @ApiOkResponse({ standardSchema: ServiceSchema.array() })
  @RequireProjectPermission('ListEnvironments')
  async get(
    @Query({ schema: GetServicesQuerySchema }) query: GetServicesQuery,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
  ): Promise<ProjectService[]> {
    if (query.permissionTarget === 'admin' && !AdminAuthorized.Manage(user.adminPermissions ?? 0n)) {
      throw new ForbiddenException('Vous ne pouvez pas demander les paramètres admin')
    }

    return this.projectServices.get(project.id, query.permissionTarget)
  }

  @Post()
  @ApiOperation({
    summary: 'Update project service configuration',
    description: 'Update project service configuration',
  })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireProjectPermission('ManageEnvironments')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  async update(
    @Body({ schema: UpdatePluginsConfigBodySchema }) body: UpdatePluginsConfigBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
  ): Promise<void> {
    const allowedRoles: Array<'user' | 'admin'> = AdminAuthorized.Manage(user.adminPermissions ?? 0n) ? ['user', 'admin'] : ['user']
    await this.projectServices.update(project.id, body, allowedRoles)
  }
}
