import type { CreateRepositoryBody, SyncRepositoryBody, UpdateRepositoryBody } from '@cpn-console/shared'
import type { Repository } from '@prisma/client'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { CreateRepositoryBodySchema, RepoSchema, SyncRepositoryBodySchema, UpdateRepositoryBodySchema } from '@cpn-console/shared'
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
} from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { ApiExternalServiceProblem } from '../../infrastructure/errors/problem.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUserType } from '../../infrastructure/permission/user/user-type.decorator'
import { RepositoryService } from './repository.service'

@ApiParam({ name: 'projectId', type: String, format: 'uuid', description: 'ID of the project.' })
@Controller('api/v2/projects/:projectId/repositories')
@RequireProject()
export class RepositoryController {
  constructor(@Inject(RepositoryService) private readonly repositoryService: RepositoryService) {}

  @Get('')
  @ApiOperation({
    summary: 'Get repositories',
    description: 'Retrieved all repositories of the project.',
  })
  @ApiOkResponse({ standardSchema: RepoSchema.array() })
  @RequireAdminPermission('ListProjects')
  @RequireProjectPermission('ListRepositories')
  list(@Project() project: ProjectContext): Promise<Repository[]> {
    return this.repositoryService.listByProjectId(project.id)
  }

  @Post('')
  @ApiOperation({
    summary: 'Create repository',
    description: 'Create new repository.',
  })
  @ApiCreatedResponse({ standardSchema: RepoSchema })
  @ApiExternalServiceProblem('Echec des services lors de la création du dépôt')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body({ schema: CreateRepositoryBodySchema }) body: CreateRepositoryBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Repository> {
    return this.repositoryService.createRepository(project.id, project.slug, body, user.userId, request.id)
  }

  @Put(':repositoryId')
  @ApiOperation({
    summary: 'Update repository',
    description: 'Update a repository by its ID.',
  })
  @ApiParam({ name: 'repositoryId', type: String, format: 'uuid', description: 'ID of the repository.' })
  @ApiOkResponse({ standardSchema: RepoSchema })
  @ApiExternalServiceProblem('Echec des services à la mise à jour du dépôt')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.OK)
  update(
    @Param('repositoryId', ParseUUIDPipe) repositoryId: string,
    @Body({ schema: UpdateRepositoryBodySchema }) body: UpdateRepositoryBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Repository> {
    return this.repositoryService.updateRepository(project.id, project.slug, repositoryId, body, user.userId, request.id)
  }

  @Post(':repositoryId/sync')
  @ApiOperation({
    summary: 'Sync repository',
    description: 'Trigger a GitLab mirror synchronization for a repository.',
  })
  @ApiParam({ name: 'repositoryId', type: String, format: 'uuid', description: 'ID of the repository.' })
  @ApiNoContentResponse()
  @ApiExternalServiceProblem('Echec des services à la synchronisation du dépôt')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.NO_CONTENT)
  sync(
    @Param('repositoryId', ParseUUIDPipe) repositoryId: string,
    @Body({ schema: SyncRepositoryBodySchema }) body: SyncRepositoryBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.repositoryService.syncRepository(project.id, repositoryId, body, user.userId, request.id)
  }

  @Delete(':repositoryId')
  @ApiOperation({
    summary: 'Delete repository',
    description: 'Delete a repository by its ID.',
  })
  @ApiParam({ name: 'repositoryId', type: String, format: 'uuid', description: 'ID of the repository.' })
  @ApiNoContentResponse()
  @ApiExternalServiceProblem('Echec des services à la suppression du dépôt')
  @RequireProjectPermission('ManageRepositories')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireUserType('human')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Param('repositoryId', ParseUUIDPipe) repositoryId: string,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.repositoryService.deleteRepository(project.id, repositoryId, user.userId, request.id)
  }
}
