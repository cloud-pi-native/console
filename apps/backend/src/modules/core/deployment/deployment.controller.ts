import type { CreateDeploymentBody, UpdateDeploymentBody } from '@cpn-console/shared'
import type { Deployment } from '@prisma/client'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import type { SerializedDeployment } from './deployment.utils'
import { CreateDeploymentBodySchema, DeploymentSchema, UpdateDeploymentBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { DeploymentService } from './deployment.service'

@ApiParam({ name: 'projectId', type: String, format: 'uuid', description: 'ID of the project.' })
@Controller('api/v1/projects/:projectId/deployments')
@RequireProject()
export class DeploymentController {
  constructor(@Inject(DeploymentService) private readonly deploymentService: DeploymentService) {}

  @Get('')
  @ApiOperation({
    summary: 'Get deployments',
    description: 'Retrieved project deployments.',
  })
  @ApiOkResponse({ standardSchema: DeploymentSchema.array() })
  @RequireAdminPermission('ListProjects')
  @RequireProjectPermission('ListDeployments')
  list(@Project() project: ProjectContext): Promise<SerializedDeployment[]> {
    return this.deploymentService.listByProjectId(project.id)
  }

  @Post('')
  @ApiOperation({
    summary: 'Create deployment',
    description: 'Create new deployment.',
  })
  @ApiCreatedResponse({ standardSchema: DeploymentSchema })
  @RequireProjectPermission('ManageDeployments')
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body({ schema: CreateDeploymentBodySchema }) body: CreateDeploymentBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Deployment> {
    return this.deploymentService.createDeployment(project.id, body, user.userId, request.id)
  }

  @Put(':deploymentId')
  @ApiOperation({
    summary: 'Update deployment',
    description: 'Update a deployment by its ID.',
  })
  @ApiParam({ name: 'deploymentId', type: String, format: 'uuid', description: 'ID of the deployment.' })
  @ApiOkResponse({ standardSchema: DeploymentSchema })
  @RequireProjectPermission('ManageDeployments')
  @HttpCode(HttpStatus.OK)
  update(
    @Param('deploymentId', ParseUUIDPipe) deploymentId: string,
    @Body({ schema: UpdateDeploymentBodySchema }) body: UpdateDeploymentBody,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Deployment> {
    return this.deploymentService.updateDeployment(project.id, deploymentId, body, user.userId, request.id)
  }

  @Delete(':deploymentId')
  @ApiOperation({
    summary: 'Delete deployment',
    description: 'Delete a deployment by its ID.',
  })
  @ApiParam({ name: 'deploymentId', type: String, format: 'uuid', description: 'ID of the deployment.' })
  @ApiNoContentResponse()
  @RequireProjectPermission('ManageDeployments')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(
    @Param('deploymentId', ParseUUIDPipe) deploymentId: string,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.deploymentService.deleteDeployment(project.id, deploymentId, user.userId, request.id)
  }
}
