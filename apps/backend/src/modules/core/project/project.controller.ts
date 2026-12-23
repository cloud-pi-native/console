import type { ProjectV2 } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { AdminAuthorized, projectContract } from '@cpn-console/shared'
import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpStatus, Inject, Post, Put, Query, Req, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger'
import { json2csv } from 'json-2-csv'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectAccess } from '../../infrastructure/permission/project/project-access.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { ProjectService } from './project.service'
import { generateProjectV2 } from './project.utils'

@Controller('api/v1/projects')
@ApiTags('projects')
export class ProjectController {
  constructor(
    @Inject(ProjectService) private readonly project: ProjectService,
  ) {}

  @Get('/data')
  @UseGuards(UserGuard)
  @RequireAdminPermission('Manage')
  @ApiOperation({ summary: 'Exporte les données des projets en CSV', operationId: 'Projects.getProjectsData' })
  @ApiOkResponse({ description: 'Export CSV des données des projets' })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getProjectsData(): Promise<string> {
    return json2csv(await this.project.getProjectsData())
  }

  @Get('')
  @UseGuards(UserGuard)
  @ApiOperation({ summary: 'Liste les projets de l utilisateur', operationId: 'Projects.listProjects' })
  @ApiQuery({ name: 'filter', required: false, description: 'Filtre sur les projets' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ProjectSchemaV2') } })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async list(
    @Query(new ZodValidationPipe(projectContract.listProjects.query)) query: typeof projectContract.listProjects.query._type,
    @AuthUser() user: UserContext,
  ): Promise<ProjectV2[]> {
    if (query.filter === 'all' && !AdminAuthorized.Manage(user.adminPermissions)) {
      throw new ForbiddenException('Seuls les admins avec les droits de visionnage des projets peuvent utiliser le filtre \'all\'')
    }
    return (await this.project.listProjects(query, user)).map(generateProjectV2)
  }

  @Post('')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageProjects')
  @ApiOperation({ summary: 'Crée un projet', operationId: 'Projects.createProject' })
  @ApiCreatedResponse({ schema: apiRef('ProjectSchemaV2') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(projectContract.createProject.body)) body: typeof projectContract.createProject.body._type,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ProjectV2> {
    return generateProjectV2(await this.project.create(body, user.userId, request.id))
  }

  @Get('/:projectId')
  @UseGuards(ProjectGuard)
  @RequireProjectAccess()
  @ApiOperation({ summary: 'Détaille un projet', operationId: 'Projects.getProject' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ schema: apiRef('ProjectSchemaV2') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Projet introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async get(
    @Project() project: ProjectContext,
  ): Promise<ProjectV2> {
    return generateProjectV2(await this.project.get(project.id))
  }

  @Put('/:projectId')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ProjectGuard)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectPermission('Manage')
  @ApiOperation({ summary: 'Met à jour un projet', operationId: 'Projects.updateProject' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ schema: apiRef('ProjectSchemaV2') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async update(
    @Body(new ZodValidationPipe(projectContract.updateProject.body)) data: typeof projectContract.updateProject.body._type,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ProjectV2> {
    return generateProjectV2(await this.project.update(data, user, project.id, request.id))
  }

  @Delete('/:projectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(ProjectGuard)
  @RequireProjectPermission('Manage')
  @ApiOperation({ summary: 'Archive un projet', operationId: 'Projects.archiveProject' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiNoContentResponse({ description: 'Projet archivé' })
  @ApiResponse({ status: 422, description: 'Action impossible sur le projet', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async archive(
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.project.archive(project.id, user.userId, request.id)
  }
}
