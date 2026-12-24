import type { Deployment, Prisma } from '@prisma/client'
import { Inject, Injectable } from '@nestjs/common'
import { PrismaService } from '../../infrastructure/database/prisma.service'

export type DeploymentWithRelations = Prisma.DeploymentGetPayload<{
  include: {
    environment: true
    deploymentSources: {
      include: {
        repository: true
        internalValueSources: true
        externalValuesRef: { include: { valueSources: true } }
      }
    }
  }
}>

const deploymentRelations = {
  environment: true,
  deploymentSources: {
    include: {
      repository: true,
      internalValueSources: { orderBy: { order: 'asc' } },
      externalValuesRef: { include: { valueSources: { orderBy: { order: 'asc' } } } },
    },
  },
} satisfies Prisma.DeploymentInclude

@Injectable()
export class DeploymentDatastoreService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  getProjectDeployment(projectId: string, deploymentId: string): Promise<DeploymentWithRelations | null> {
    return this.prisma.deployment.findUnique({
      where: { id: deploymentId, projectId },
      include: deploymentRelations,
    })
  }

  async hasProjectEnvironment(projectId: string, environmentId: string): Promise<boolean> {
    const count = await this.prisma.environment.count({ where: { id: environmentId, projectId } })
    return count === 1
  }

  async hasProjectRepositories(projectId: string, repositoryIds: string[]): Promise<boolean> {
    const uniqueIds = [...new Set(repositoryIds)]
    const count = await this.prisma.repository.count({ where: { id: { in: uniqueIds }, projectId } })
    return count === uniqueIds.length
  }

  getDeploymentsByProjectId(projectId: string): Promise<DeploymentWithRelations[]> {
    return this.prisma.deployment.findMany({
      where: { projectId },
      include: deploymentRelations,
      orderBy: { createdAt: 'asc' },
    })
  }

  createDeployment(data: Prisma.DeploymentCreateInput): Promise<Deployment> {
    return this.prisma.deployment.create({ data })
  }

  updateDeployment(deploymentId: string, data: Prisma.DeploymentUpdateInput): Promise<Deployment> {
    return this.prisma.deployment.update({
      where: { id: deploymentId },
      data,
    })
  }

  deleteDeployment(deploymentId: string): Promise<Deployment> {
    return this.prisma.deployment.delete({
      where: { id: deploymentId },
    })
  }

  deleteAllDeploymentsByProjectId(projectId: string): Promise<Prisma.BatchPayload> {
    return this.prisma.deployment.deleteMany({
      where: { projectId },
    })
  }
}
