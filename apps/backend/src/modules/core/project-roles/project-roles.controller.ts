import type { CreateProjectRoleBody, PatchProjectRolesBody, RoleMemberCounts } from '@cpn-console/shared'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import type { ProjectRoleResponse } from './project-roles.utils'
import { CreateProjectRoleBodySchema, PatchProjectRolesBodySchema, ProjectRoleSchema, RoleMemberCountsSchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { ProjectRolesService } from './project-roles.service'

@ApiParam({ name: 'projectId', type: String, format: 'uuid', description: 'ID of the project.' })
@Controller('api/v1/projects')
@RequireProject()
export class ProjectRolesController {
  constructor(
    @Inject(ProjectRolesService) private readonly projectRoles: ProjectRolesService,
  ) {}

  @Get('/:projectId/roles')
  @ApiOperation({
    summary: 'Get project roles',
    description: 'Get the roles of a project.',
  })
  @ApiOkResponse({ standardSchema: ProjectRoleSchema.array() })
  @RequireProjectPermission('ListRoles')
  async list(
    @Project() project: ProjectContext,
  ): Promise<ProjectRoleResponse[]> {
    return this.projectRoles.list(project.id)
  }

  @Post('/:projectId/roles')
  @ApiOperation({
    summary: 'Create project role',
    description: 'Create a role in a project and return the updated list of roles.',
  })
  @ApiCreatedResponse({ standardSchema: ProjectRoleSchema.array() })
  @HttpCode(HttpStatus.CREATED)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageRoles')
  async create(
    @Body({ schema: CreateProjectRoleBodySchema }) body: CreateProjectRoleBody,
    @Project() project: ProjectContext,
  ): Promise<ProjectRoleResponse[]> {
    return this.projectRoles.create(project.id, body)
  }

  @Patch('/:projectId/roles')
  @ApiOperation({
    summary: 'Update project roles',
    description: 'Update several roles of a project at once and return the updated list of roles.',
  })
  @ApiOkResponse({ standardSchema: ProjectRoleSchema.array() })
  @HttpCode(HttpStatus.OK)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageRoles')
  async update(
    @Body({ schema: PatchProjectRolesBodySchema }) body: PatchProjectRolesBody,
    @Project() project: ProjectContext,
  ): Promise<ProjectRoleResponse[]> {
    return this.projectRoles.update(project.id, body)
  }

  @Get('/:projectId/roles/member-counts')
  @ApiOperation({
    summary: 'Count project role members',
    description: 'Get the number of members of each project role, keyed by role ID.',
  })
  @ApiOkResponse({ standardSchema: RoleMemberCountsSchema })
  @RequireProjectPermission('ListRoles')
  async countMembers(
    @Project() project: ProjectContext,
  ): Promise<RoleMemberCounts> {
    return this.projectRoles.countMembers(project.id)
  }

  @Delete('/:projectId/roles/:roleId')
  @ApiOperation({
    summary: 'Delete project role',
    description: 'Delete a project role by its ID.',
  })
  @ApiParam({ name: 'roleId', type: String, format: 'uuid', description: 'ID of the role.' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageRoles')
  async delete(
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Project() project: ProjectContext,
  ): Promise<void> {
    return this.projectRoles.delete(project.id, roleId)
  }
}
