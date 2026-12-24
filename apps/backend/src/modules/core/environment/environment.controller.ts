import type { CreateEnvironmentBody, UpdateEnvironmentBody } from '@cpn-console/shared'
import type { Environment } from '@prisma/client'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import type { EnvironmentWithStage } from './environment-datastore.service'
import { CreateEnvironmentBodySchema, EnvironmentSchema, EnvironmentWithDeploymentsCountSchema, UpdateEnvironmentBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { ApiExternalServiceProblem } from '../../infrastructure/errors/problem.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { EnvironmentService } from './environment.service'

@ApiParam({ name: 'projectId', type: String, format: 'uuid', description: 'ID of the project.' })
@Controller('api/v2/projects/:projectId/environments')
@RequireProject()
export class EnvironmentController {
  constructor(@Inject(EnvironmentService) private readonly environmentService: EnvironmentService) {}

  @Get('')
  @ApiOperation({
    summary: 'Get environments',
    description: 'Retrieved project environments.',
  })
  @ApiOkResponse({ standardSchema: EnvironmentWithDeploymentsCountSchema.array() })
  @RequireAdminPermission('ListProjects')
  @RequireProjectPermission('ListEnvironments')
  list(@Project() project: ProjectContext): Promise<EnvironmentWithStage[]> {
    return this.environmentService.listByProjectId(project.id)
  }

  @Post('')
  @ApiOperation({
    summary: 'Create environment',
    description: 'Create new environment.',
  })
  @ApiCreatedResponse({ standardSchema: EnvironmentSchema })
  @ApiExternalServiceProblem('Echec des services à la création de l\'environnement')
  @RequireProjectPermission('ManageEnvironments')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body({ schema: CreateEnvironmentBodySchema }) body: CreateEnvironmentBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Environment> {
    return this.environmentService.createEnvironment(project.id, body, user.userId, request.id)
  }

  @Put(':environmentId')
  @ApiOperation({
    summary: 'Update environment',
    description: 'Update an environment by its ID.',
  })
  @ApiParam({ name: 'environmentId', type: String, format: 'uuid', description: 'ID of the environment.' })
  @ApiOkResponse({ standardSchema: EnvironmentSchema })
  @ApiExternalServiceProblem('Echec des services à la mise à jour de l\'environnement')
  @RequireProjectPermission('ManageEnvironments')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @HttpCode(HttpStatus.OK)
  update(
    @Param('environmentId', ParseUUIDPipe) environmentId: string,
    @Body({ schema: UpdateEnvironmentBodySchema }) body: UpdateEnvironmentBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Environment> {
    return this.environmentService.updateEnvironment(project.id, environmentId, body, user.userId, request.id)
  }

  @Delete(':environmentId')
  @ApiOperation({
    summary: 'Delete environment',
    description: 'Delete an environment by its ID.',
  })
  @ApiParam({ name: 'environmentId', type: String, format: 'uuid', description: 'ID of the environment.' })
  @ApiNoContentResponse()
  @ApiExternalServiceProblem('Echec des services à la suppression de l\'environnement')
  @RequireProjectPermission('ManageEnvironments')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Param('environmentId', ParseUUIDPipe) environmentId: string,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.environmentService.deleteEnvironment(project.id, environmentId, user.userId, request.id)
  }
}
