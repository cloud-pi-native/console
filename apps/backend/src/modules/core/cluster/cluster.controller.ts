import type { CleanedCluster, ClusterAssociatedEnvironments, ClusterDetails, ClusterUsage, CreateClusterBody, DeleteClusterQuery, UpdateClusterBody } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ClusterDetailsRecord } from './cluster-queries.utils'
import { CleanedClusterSchema, ClusterAssociatedEnvironmentsSchema, clusterContract, ClusterDetailsSchema, ClusterUsageSchema, CreateClusterBodySchema, DeleteClusterQuerySchema, UpdateClusterBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { ApiExternalServiceProblem } from '../../infrastructure/errors/problem.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { ClusterService } from './cluster.service'
import { toClusterAssociatedEnvironments, toClusterDetails, toClusters } from './cluster.utils'

@Controller('api/v1/clusters')
@RequireUser()
export class ClusterController {
  constructor(@Inject(ClusterService) private readonly clusterService: ClusterService) {}

  @Get('')
  @ApiOperation({
    summary: 'Get clusters',
    description: 'Retrieve clusters authorized for user',
  })
  @ApiOkResponse({ standardSchema: CleanedClusterSchema.array() })
  async list(@AuthUser() user: UserContext): Promise<CleanedCluster[]> {
    return toClusters(await this.clusterService.listClustersForUser(user))
  }

  @Get(':clusterId')
  @ApiOperation({
    summary: 'Get cluster details',
    description: 'Retrieved details of a cluster.',
  })
  @ApiParam({ name: 'clusterId', type: String, format: 'uuid', description: 'ID of the cluster.' })
  @ApiOkResponse({ standardSchema: ClusterDetailsSchema })
  @RequireAdminPermission('ListClusters')
  async getDetails(@Param('clusterId', ParseUUIDPipe) clusterId: string): Promise<ClusterDetails> {
    return toClusterDetails(await this.clusterService.getClusterDetailsRecord(clusterId))
  }

  @Get('usage/:clusterId')
  @ApiOperation({
    summary: 'Get cluster usage',
    description: 'Retrieved resources usage of a cluster.',
  })
  @ApiParam({ name: 'clusterId', type: String, format: 'uuid', description: 'ID of the cluster.' })
  @ApiOkResponse({ standardSchema: ClusterUsageSchema })
  @RequireAdminPermission('ListClusters')
  getUsage(@Param('clusterId', ParseUUIDPipe) clusterId: string): Promise<ClusterUsage> {
    return this.clusterService.getClusterUsage(clusterId)
  }

  @Get(':clusterId/environments')
  @ApiOperation({
    summary: 'Get cluster envs',
    description: 'Retrieved environments linked to a cluster.',
  })
  @ApiParam({ name: 'clusterId', type: String, format: 'uuid', description: 'ID of the cluster.' })
  @ApiOkResponse({ standardSchema: ClusterAssociatedEnvironmentsSchema })
  @RequireAdminPermission('ListClusters')
  async getEnvironments(@Param('clusterId', ParseUUIDPipe) clusterId: string): Promise<ClusterAssociatedEnvironments> {
    return toClusterAssociatedEnvironments(await this.clusterService.getClusterAssociatedEnvironments(clusterId))
  }

  @Post('')
  @ApiOperation({
    summary: 'Create cluster',
    description: 'Create new cluster.',
  })
  @ApiCreatedResponse({ standardSchema: ClusterDetailsSchema })
  @ApiExternalServiceProblem('Echec des services à la création du cluster')
  @RequireAdminPermission('ManageClusters')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body({ schema: CreateClusterBodySchema }) body: CreateClusterBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ClusterDetails> {
    const record: ClusterDetailsRecord = await this.clusterService.createCluster(body, user.userId, request.id)
    return toClusterDetails(record)
  }

  @Put(':clusterId')
  @ApiOperation({
    summary: 'Update cluster',
    description: 'Update a cluster by its ID.',
  })
  @ApiParam({ name: 'clusterId', type: String, format: 'uuid', description: 'ID of the cluster.' })
  @ApiOkResponse({ standardSchema: ClusterDetailsSchema })
  @ApiExternalServiceProblem('Echec des services à la mise à jour du cluster')
  @RequireAdminPermission('ManageClusters')
  @HttpCode(HttpStatus.OK)
  async update(
    @Param('clusterId', ParseUUIDPipe) clusterId: string,
    @Body({ schema: UpdateClusterBodySchema }) body: UpdateClusterBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<ClusterDetails> {
    const record = await this.clusterService.updateCluster(body, clusterId, user.userId, request.id)
    return toClusterDetails(record)
  }

  @Delete(':clusterId')
  @ApiOperation({
    summary: 'Delete cluster',
    description: 'Delete a cluster by its ID.',
  })
  @ApiParam({ name: 'clusterId', type: String, format: 'uuid', description: 'ID of the cluster.' })
  @ApiNoContentResponse({ standardSchema: clusterContract.deleteCluster.responses[204] })
  @ApiExternalServiceProblem('Echec des services à la suppression du cluster')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAdminPermission('ManageClusters')
  async delete(
    @Param('clusterId', ParseUUIDPipe) clusterId: string,
    @Query({ schema: DeleteClusterQuerySchema }) { force }: DeleteClusterQuery,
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
