import type { CreateRepository, SyncRepository, UpdateRepository } from '@cpn-console/shared'
import type { Repository } from '@prisma/client'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { CreateRepositorySchema, SyncRepositorySchema, UpdateRepositorySchema } from '@cpn-console/shared'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUserType } from '../../infrastructure/permission/user/user-type.decorator'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { RepositoryService } from './repository.service'

@Controller('api/v2/projects/:projectId/repositories')
@ApiTags('repositories')
@UseGuards(ProjectGuard)
export class RepositoryController {
  constructor(@Inject(RepositoryService) private readonly repositoryService: RepositoryService) {}

  @Get('')
  @RequireAdminPermission('ListProjects')
  @RequireProjectPermission('ListRepositories')
  @ApiOperation({ summary: 'Liste les dépôts d un projet', operationId: 'RepositoriesV2.listRepositoriesV2' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('RepoSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  list(@Project() project: ProjectContext): Promise<Repository[]> {
    return this.repositoryService.listByProjectId(project.id)
  }

  @Post('')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crée un dépôt', operationId: 'RepositoriesV2.createRepositoryV2' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiCreatedResponse({ schema: apiRef('RepoSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  create(
    @Body(new ZodValidationPipe(CreateRepositorySchema)) repositoryToCreate: CreateRepository,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Repository> {
    return this.repositoryService.createRepository(project.id, project.slug, repositoryToCreate, user.userId, request.id)
  }

  @Put(':repositoryId')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Met à jour un dépôt', operationId: 'RepositoriesV2.updateRepositoryV2' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiParam({ name: 'repositoryId', required: true, description: 'Identifiant du dépôt' })
  @ApiOkResponse({ schema: apiRef('RepoSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  update(
    @Param('repositoryId', ParseUUIDPipe) repositoryId: string,
    @Body(new ZodValidationPipe(UpdateRepositorySchema)) repositoryToUpdate: UpdateRepository,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Repository> {
    return this.repositoryService.updateRepository(project.id, project.slug, repositoryId, repositoryToUpdate, user.userId, request.id)
  }

  @Post(':repositoryId/sync')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Synchronise un dépôt', operationId: 'RepositoriesV2.syncRepositoryV2' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiParam({ name: 'repositoryId', required: true, description: 'Identifiant du dépôt' })
  @ApiNoContentResponse({ description: 'Synchronisation déclenchée' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 422, description: 'Entité non traitable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  sync(
    @Param('repositoryId', ParseUUIDPipe) repositoryId: string,
    @Body(new ZodValidationPipe(SyncRepositorySchema)) syncRequest: SyncRepository,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.repositoryService.syncRepository(project.id, repositoryId, syncRequest, user.userId, request.id)
  }

  @Delete(':repositoryId')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprime un dépôt', operationId: 'RepositoriesV2.deleteRepositoryV2' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiParam({ name: 'repositoryId', required: true, description: 'Identifiant du dépôt' })
  @ApiNoContentResponse({ description: 'Dépôt supprimé' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  delete(
    @Param('repositoryId', ParseUUIDPipe) repositoryId: string,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.repositoryService.deleteRepository(project.id, repositoryId, user.userId, request.id)
  }
}
