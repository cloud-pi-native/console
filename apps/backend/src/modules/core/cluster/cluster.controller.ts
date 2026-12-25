import type { CleanedCluster, ClusterAssociatedEnvironments, ClusterDetails, ClusterUsage, CreateClusterBody, DeleteClusterQuery, UpdateClusterBody } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ClusterDetailsRecord } from './cluster-queries.utils'
import {
  CreateClusterBodySchema,
  DeleteClusterQuerySchema,
  UpdateClusterBodySchema,
} from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { ClusterService } from './cluster.service'
import { toClusterAssociatedEnvironments, toClusterDetails, toClusters } from './cluster.utils'

@Controller('api/v1/clusters')
@ApiTags('clusters')
@UseGuards(UserGuard)
export class ClusterController {
  constructor(@Inject(ClusterService) private readonly clusterService: ClusterService) {}

  @Get('')
  @ApiOperation({ summary: 'Liste les clusters accessibles', operationId: 'Clusters.listClusters' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('CleanedClusterSchema') } })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async list(@AuthUser() user: UserContext): Promise<CleanedCluster[]> {
    return toClusters(await this.clusterService.listClustersForUser(user))
  }

  @Get(':clusterId')
  @RequireAdminPermission('ListClusters')
  @ApiOperation({ summary: 'Détaille un cluster', operationId: 'Clusters.getClusterDetails' })
  @ApiParam({ name: 'clusterId', required: true, description: 'Identifiant du cluster' })
  @ApiOkResponse({ schema: apiRef('ClusterDetailsSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Cluster introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getDetails(@Param('clusterId', ParseUUIDPipe) clusterId: string): Promise<ClusterDetails> {
    return toClusterDetails(await this.clusterService.getClusterDetailsRecord(clusterId))
  }

  @Get(':clusterId/usage')
  @RequireAdminPermission('ListClusters')
  @ApiOperation({ summary: 'Mesure l usage d un cluster', operationId: 'Clusters.getClusterUsage' })
  @ApiParam({ name: 'clusterId', required: true, description: 'Identifiant du cluster' })
  @ApiOkResponse({ schema: apiRef('ClusterUsageSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Cluster introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  getUsage(@Param('clusterId', ParseUUIDPipe) clusterId: string): Promise<ClusterUsage> {
    return this.clusterService.getClusterUsage(clusterId)
  }

  @Get(':clusterId/environments')
  @RequireAdminPermission('ListClusters')
  @ApiOperation({ summary: 'Liste les environnements d un cluster', operationId: 'Clusters.getClusterEnvironments' })
  @ApiParam({ name: 'clusterId', required: true, description: 'Identifiant du cluster' })
  @ApiOkResponse({ schema: apiRef('EnvironmentWithDeploymentsCountSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Cluster introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getEnvironments(@Param('clusterId', ParseUUIDPipe) clusterId: string): Promise<ClusterAssociatedEnvironments> {
    return toClusterAssociatedEnvironments(await this.clusterService.getClusterAssociatedEnvironments(clusterId))
  }

  @Post('')
  @RequireAdminPermission('ManageClusters')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crée un cluster', operationId: 'Clusters.createCluster' })
  @ApiCreatedResponse({ schema: apiRef('ClusterDetailsSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(CreateClusterBodySchema)) data: CreateClusterBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ClusterDetails> {
    const record: ClusterDetailsRecord = await this.clusterService.createCluster(data, user.userId, request.id)
    return toClusterDetails(record)
  }

  @Put(':clusterId')
  @RequireAdminPermission('ManageClusters')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Met à jour un cluster', operationId: 'Clusters.updateCluster' })
  @ApiParam({ name: 'clusterId', required: true, description: 'Identifiant du cluster' })
  @ApiOkResponse({ schema: apiRef('ClusterDetailsSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Cluster introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async update(
    @Param('clusterId', ParseUUIDPipe) clusterId: string,
    @Body(new ZodValidationPipe(UpdateClusterBodySchema)) data: UpdateClusterBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ClusterDetails> {
    const record = await this.clusterService.updateCluster(data, clusterId, user.userId, request.id)
    return toClusterDetails(record)
  }

  @Delete(':clusterId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAdminPermission('ManageClusters')
  @ApiOperation({ summary: 'Supprime un cluster', operationId: 'Clusters.deleteCluster' })
  @ApiParam({ name: 'clusterId', required: true, description: 'Identifiant du cluster' })
  @ApiQuery({ name: 'force', required: false, description: 'Supprime les environnements associés de force' })
  @ApiNoContentResponse({ description: 'Cluster supprimé' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Cluster introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async delete(
    @Param('clusterId', ParseUUIDPipe) clusterId: string,
    @Query(new ZodValidationPipe(DeleteClusterQuerySchema)) { force }: DeleteClusterQuery,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<string | null> {
    const forcedCount = await this.clusterService.deleteCluster({
      clusterId,
      userId: user.userId,
      requestId: request.id,
      force,
    })
    if (!forcedCount) return null
    return `${forcedCount} environnements supprimés de force, n'oubliez pas de reprovisionner les projets concernés`
  }
}
