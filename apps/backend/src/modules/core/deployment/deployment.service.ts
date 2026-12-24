import type { CreateDeploymentBody, UpdateDeploymentBody } from '@cpn-console/shared'
import type { Deployment } from '@prisma/client'
import type { EventLogAction } from '../events/app-events.service'
import type { DeploymentWithRelations } from './deployment-datastore.service'
import type { SerializedDeployment } from './deployment.utils'
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { AppEventsService } from '../events/app-events.service'
import { DeploymentDatastoreService } from './deployment-datastore.service'
import {
  buildDeploymentSourceCreate,
  buildDeploymentSourceUpdate,
  listReferencedRepositoryIds,
  parseCreateDeployment,
  parseUpdateDeployment,
  serializeDeployment,
} from './deployment.utils'

@Injectable()
export class DeploymentService {
  private readonly logger = new Logger(DeploymentService.name)

  constructor(
    @Inject(DeploymentDatastoreService) private readonly deploymentDatastoreService: DeploymentDatastoreService,
    @Inject(AppEventsService) private readonly appEvents: AppEventsService,
  ) {}

  async listByProjectId(projectId: string): Promise<SerializedDeployment[]> {
    const deployments = await this.deploymentDatastoreService.getDeploymentsByProjectId(projectId)
    return deployments.map(serializeDeployment)
  }

  async createDeployment(projectId: string, deploymentToCreate: CreateDeploymentBody, userId: string, requestId: string): Promise<Deployment> {
    const model = parseCreateDeployment(deploymentToCreate)
    await this.checkProjectReferences(projectId, model.environmentId, listReferencedRepositoryIds(model.deploymentSources))

    const deployment = await this.deploymentDatastoreService.createDeployment({
      name: model.name,
      project: { connect: { id: projectId } },
      autosync: model.autosync,
      environment: { connect: { id: model.environmentId } },
      deploymentSources: {
        create: model.deploymentSources.map(buildDeploymentSourceCreate),
      },
    })

    this.reconcileProject(projectId, 'Create Deployment', userId, requestId)
    return deployment
  }

  async updateDeployment(projectId: string, deploymentId: string, deploymentToUpdate: UpdateDeploymentBody, userId: string, requestId: string): Promise<Deployment> {
    const existing = await this.getProjectDeploymentOrThrow(projectId, deploymentId)
    const model = parseUpdateDeployment(deploymentToUpdate)
    await this.checkProjectReferences(
      projectId,
      model.environmentId,
      listReferencedRepositoryIds([...model.deploymentSourcesToCreate, ...model.deploymentSourcesToUpdate]),
    )

    const keptDeploymentSourceIds = new Set(model.deploymentSourcesToUpdate.map(source => source.id))
    const deploymentSourceIdsToDelete = existing.deploymentSources
      .filter(source => !keptDeploymentSourceIds.has(source.id))
      .map(source => source.id)

    // Tracks which existing deployment sources already own an external ref, so
    // the update knows when it must delete a removed one.
    const sourcesWithExternalValuesRef = new Set(
      existing.deploymentSources
        .filter(source => source.externalValuesRef)
        .map(source => source.id),
    )

    const deployment = await this.deploymentDatastoreService.updateDeployment(deploymentId, {
      name: model.name,
      autosync: model.autosync,
      environment: { connect: { id: model.environmentId } },
      deploymentSources: {
        deleteMany: {
          id: { in: deploymentSourceIdsToDelete },
        },
        create: model.deploymentSourcesToCreate.map(buildDeploymentSourceCreate),
        update: model.deploymentSourcesToUpdate.map(source => ({
          where: { id: source.id },
          data: buildDeploymentSourceUpdate(source, sourcesWithExternalValuesRef.has(source.id)),
        })),
      },
    })
    this.reconcileProject(projectId, 'Update Deployment', userId, requestId)
    return deployment
  }

  async deleteDeployment(projectId: string, deploymentId: string, userId: string, requestId: string): Promise<void> {
    await this.getProjectDeploymentOrThrow(projectId, deploymentId)
    await this.deploymentDatastoreService.deleteDeployment(deploymentId)
    this.reconcileProject(projectId, 'Delete Deployment', userId, requestId)
  }

  async deleteAllDeploymentsByProjectId(projectId: string): Promise<void> {
    await this.deploymentDatastoreService.deleteAllDeploymentsByProjectId(projectId)
    await this.appEvents.emitProjectResourceEvent('deployment.delete', projectId, { action: 'Delete all project deployments' })
  }

  private async getProjectDeploymentOrThrow(projectId: string, deploymentId: string): Promise<DeploymentWithRelations> {
    const deployment = await this.deploymentDatastoreService.getProjectDeployment(projectId, deploymentId)
    if (!deployment) throw new NotFoundException('Déploiement introuvable')
    return deployment
  }

  private async checkProjectReferences(projectId: string, environmentId: string, repositoryIds: string[]): Promise<void> {
    if (!await this.deploymentDatastoreService.hasProjectEnvironment(projectId, environmentId)) {
      throw new BadRequestException('L\'environnement n\'appartient pas au projet')
    }
    if (!await this.deploymentDatastoreService.hasProjectRepositories(projectId, repositoryIds)) {
      throw new BadRequestException('Un des dépôts n\'appartient pas au projet')
    }
  }

  /**
   * Triggers the project reconciliation without blocking the response: listener
   * outcomes (including failures) are persisted in the admin log by AppEventsService.
   */
  private reconcileProject(projectId: string, action: EventLogAction, userId: string, requestId: string): void {
    this.appEvents.emitProjectResourceEvent('deployment.upsert', projectId, { action, userId, requestId })
      .catch((error: unknown) => {
        this.logger.error(`project.upsert reconciliation failed (projectId=${projectId})`, error instanceof Error ? error.stack : String(error))
      })
  }
}
