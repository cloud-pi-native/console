import type { CreateProjectBody, ListProjectsQuery, ProjectV2, UpdateProjectBody } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { AdminAuthorized, CreateProjectBodySchema, ErrorSchema, ListProjectsQuerySchema, projectContract, UpdateProjectBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Post, Put, Query, Req, UnprocessableEntityException } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiUnprocessableEntityResponse } from '@nestjs/swagger'
import { json2csv } from 'json-2-csv'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectAccess } from '../../infrastructure/permission/project/project-access.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { ProjectService } from './project.service'
import { generateProjectV2 } from './project.utils'

@Controller('api/v1/projects')
export class ProjectController {
  constructor(
    @Inject(ProjectService) private readonly project: ProjectService,
  ) {}

  @Get('/data')
  @ApiOperation({
    summary: 'Download projects csv report',
    description: 'Retrieve all projects data for download as CSV file.',
  })
  @ApiOkResponse({ standardSchema: projectContract.getProjectsData.responses[200] })
  @RequireUser()
  @RequireAdminPermission('Manage')
  async getProjectsData(): Promise<string> {
    return json2csv(await this.project.getProjectsData())
  }

  @Get('')
  @ApiOperation({
    summary: 'Get projects',
    description: 'Get projects with filters',
  })
  @ApiOkResponse({ standardSchema: projectContract.listProjects.responses[200] })
  @RequireUser()
  async list(
    @Query({ schema: ListProjectsQuerySchema }) query: ListProjectsQuery,
    @AuthUser() user: UserContext,
  ): Promise<ProjectV2[]> {
    if (query.filter === 'all' && !AdminAuthorized.Manage(user.adminPermissions)) {
      throw new ForbiddenException('Seuls les admins avec les droits de visionnage des projets peuvent utiliser le filtre \'all\'')
    }
    return (await this.project.listProjects(query, user)).map(generateProjectV2)
  }

  @Post('')
  @ApiOperation({
    summary: 'Create project',
    description: 'Create a new project.',
  })
  @ApiCreatedResponse({ standardSchema: projectContract.createProject.responses[201] })
  @HttpCode(HttpStatus.CREATED)
  @RequireUser()
  @RequireAdminPermission('ManageProjects')
  async create(
    @Body({ schema: CreateProjectBodySchema }) body: CreateProjectBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ProjectV2> {
    return generateProjectV2(await this.project.create(body, user.userId, request.id))
  }

  @Get('/:projectId')
  @ApiOperation({
    summary: 'Get a project',
    description: 'Get a project',
  })
  @ApiParam({ name: 'projectId', type: String, description: 'ID or slug of the project.' })
  @ApiOkResponse({ standardSchema: projectContract.getProject.responses[200] })
  @RequireProject()
  @RequireProjectAccess()
  async get(
    @Project() project: ProjectContext,
  ): Promise<ProjectV2> {
    return generateProjectV2(await this.project.get(project.id))
  }

  @Put('/:projectId')
  @ApiOperation({
    summary: 'Update project',
    description: 'Update a project.',
  })
  @ApiParam({ name: 'projectId', type: String, description: 'ID or slug of the project.' })
  @ApiOkResponse({ standardSchema: projectContract.updateProject.responses[200] })
  @HttpCode(HttpStatus.OK)
  @RequireProject()
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectPermission('Manage')
  async update(
    @Body({ schema: UpdateProjectBodySchema }) body: UpdateProjectBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ProjectV2> {
    return generateProjectV2(await this.project.update(body, user, project.id, request.id))
  }

  @Delete('/:projectId')
  @ApiOperation({
    summary: 'Delete project',
    description: 'Delete a project.',
  })
  @ApiParam({ name: 'projectId', type: String, description: 'ID or slug of the project.' })
  @ApiNoContentResponse()
  @ApiUnprocessableEntityResponse({
    description: 'Unprocessable Entity: an external service failed.',
    standardSchema: ErrorSchema,
    example: new UnprocessableEntityException('Echec des services à la suppression du projet').getResponse(),
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireProject()
  @RequireProjectPermission('Manage')
  async archive(
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.project.archive(project.id, user.userId, request.id)
  }
}
