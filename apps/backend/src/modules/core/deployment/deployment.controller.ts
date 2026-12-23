import type { CreateDeployment, UpdateDeployment } from '@cpn-console/shared'
import type { Deployment } from '@prisma/client'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import type { SerializedDeployment } from './deployment.utils'
import { CreateDeploymentSchema, UpdateDeploymentSchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Post, Put, Req, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { DeploymentService } from './deployment.service'

@Controller('api/v1/projects/:projectId/deployments')
@ApiTags('deployments')
@UseGuards(ProjectGuard)
export class DeploymentController {
  constructor(@Inject(DeploymentService) private readonly deploymentService: DeploymentService) {}

  @Get('')
  @RequireAdminPermission('ListProjects')
  @RequireProjectPermission('ListDeployments')
  @ApiOperation({ summary: 'Liste les déploiements d un projet', operationId: 'Deployments.listDeployments' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('DeploymentSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  list(@Project() project: ProjectContext): Promise<SerializedDeployment[]> {
    return this.deploymentService.listByProjectId(project.id)
  }

  @Post('')
  @RequireProjectPermission('ManageDeployments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crée un déploiement', operationId: 'Deployments.createDeployment' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiCreatedResponse({ schema: apiRef('DeploymentSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  create(
    @Body(new ZodValidationPipe(CreateDeploymentSchema)) data: CreateDeployment,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Deployment> {
    return this.deploymentService.createDeployment(project.id, data, user.userId, request.id)
  }

  @Put(':deploymentId')
  @RequireProjectPermission('ManageDeployments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Met à jour un déploiement', operationId: 'Deployments.updateDeployment' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiParam({ name: 'deploymentId', required: true, description: 'Identifiant du déploiement' })
  @ApiOkResponse({ schema: apiRef('DeploymentSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  update(
    @Param('deploymentId') deploymentId: string, @Body(new ZodValidationPipe(UpdateDeploymentSchema))
    data: UpdateDeployment,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Deployment> {
    return this.deploymentService.updateDeployment(project.id, deploymentId, data, user.userId, request.id)
  }

  @Delete(':deploymentId')
  @RequireProjectPermission('ManageDeployments')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprime un déploiement', operationId: 'Deployments.deleteDeployment' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiParam({ name: 'deploymentId', required: true, description: 'Identifiant du déploiement' })
  @ApiNoContentResponse({ description: 'Déploiement supprimé' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  delete(
    @Param('deploymentId') deploymentId: string,
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.deploymentService.deleteDeployment(project.id, deploymentId, user.userId, request.id)
  }
}
