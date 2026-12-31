import type { ConfigType } from '@nestjs/config'
import type { PluginResults } from '../plugin/plugin.utils'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { baseConfigFactory } from '../../../config/base.config'
import { PrismaService } from '../../infrastructure/database/prisma.service'
import { LogService } from '../log/log.service'
import { getFailedPlugins, mergePluginResults } from '../plugin/plugin.utils'
import { formatEventLogData, isPluginResults } from './app-events.utils'

export type ProjectEventName = 'project.upsert' | 'project.delete'

/**
 * Per-resource project events: same {projectId} payload; the granularity is in
 * which listeners subscribe, not in what they refetch.
 */
export type ProjectResourceEventName
  = | 'projectRole.upsert' | 'projectRole.delete'
    | 'deployment.upsert' | 'deployment.delete'
    | 'environment.upsert' | 'environment.delete'
    | 'repository.upsert' | 'repository.delete'

export interface ProjectEventPayload {
  projectId: string
}
export type ProjectMemberEventName = 'projectMember.upsert' | 'projectMember.delete'
export type AdminRoleEventName = 'adminRole.upsert' | 'adminRole.delete'
export type RepositoryEventName = 'repository.sync'
export type ZoneEventName = 'zone.upsert' | 'zone.delete'

export interface AdminRoleEventPayload {
  id: string
  oidcGroup?: string
  members?: Array<{ id: string, email: string, firstName: string, lastName: string }>
}

export interface ZoneEventPayload {
  id: string
}

export interface ProjectMemberEventPayload {
  projectId: string
  userId: string
}

/** Batched member event: one emission reconciles the whole batch once. */
export interface ProjectMembersEventPayload {
  projectId: string
  userIds: string[]
}

export type RepositorySyncEventPayload = {
  projectId: string
  repositoryId: string
} & (
  { syncAllBranches: true }
  | { syncAllBranches: false, branchName: string }
)

export type ClusterEventName = 'cluster.upsert' | 'cluster.delete'

/** `zoneId` is the zone the cluster belonged to BEFORE the change. */
export interface ClusterEventPayload {
  clusterId: string
  zoneId?: string
}

/** Admin-log action labels (legacy hooks wording). */
export type EventLogAction
  = | 'Create Project' | 'Update Project' | 'Delete all project resources'
    | 'Replay hooks for Project' | 'Upsert Project Role'
    | 'Create Deployment' | 'Update Deployment' | 'Delete Deployment'
    | 'Delete all project deployments'
    | 'Create Environment' | 'Update Environment' | 'Delete Environment'
    | 'Create Repository' | 'Update Repository' | 'Delete Repository' | 'Sync Repository'
    | 'Add Project Member' | 'Update Project Member' | 'Remove Project Member'
    | 'Create Admin Role' | 'Update Admin Role' | 'Delete Admin Role'
    | 'Update Users'
    | 'Create zone' | 'Update zone' | 'Delete zone'
    | 'Create Cluster' | 'Update Cluster' | 'Delete Cluster'

export interface EventContext {
  /** Action label persisted in the admin log. */
  action: EventLogAction
  userId?: string | null
  requestId?: string | null
}

/**
 * Single entry point to emit domain events: emits through EventEmitter2, merges the
 * `PluginResults` returned by every `capturePluginResult` listener and persists one admin
 * log per event. Emitters only provide an id and the log context.
 */
@Injectable()
export class AppEventsService {
  private readonly logger = new Logger(AppEventsService.name)

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly eventEmitter: EventEmitter2,
    @Inject(LogService) private readonly logs: LogService,
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
  ) {}

  /**
   * Emits a project event by id and logs the merged listener results. Every
   * listener refetches the row by id: at `project.delete` emit time the archiving
   * transaction has not run yet, so a refetch sees the same intact state.
   */
  async emitProjectEvent(
    event: ProjectEventName,
    projectId: string,
    context: EventContext,
  ): Promise<PluginResults> {
    const results = await this.emitAndLog(event, { projectId }, projectId, context)
    await this.updateProjectStatus(event, projectId, results)
    return results
  }

  /**
   * Emits a per-resource project event. Resource events never write the project
   * status: `failed`/`created` reflect project provisioning. Plugin failures are
   * logged and returned to callers that await this; fire-and-forget callers (e.g.
   * DeploymentService.reconcileProject) only get the log entry, never a 422.
   */
  async emitProjectResourceEvent(
    event: ProjectResourceEventName,
    projectId: string,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, { projectId }, projectId, context)
  }

  async emitProjectMemberEvent(
    event: ProjectMemberEventName,
    payload: ProjectMemberEventPayload,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, payload, payload.projectId, context)
  }

  /**
   * Batched member event: a single emission carries every affected user, so listeners
   * (e.g. Keycloak) reconcile the project once per batch instead of once per member.
   */
  async emitProjectMembersEvent(
    event: ProjectMemberEventName,
    payload: ProjectMembersEventPayload,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, payload, payload.projectId, context)
  }

  /**
   * Emits a repository event. Unlike `project.upsert`, the caller awaits the merged
   * results and decides what to do with a failure — a sync is a user-triggered action
   * whose outcome belongs in the response, not only in the admin log.
   */
  async emitRepositoryEvent(
    event: RepositoryEventName,
    payload: RepositorySyncEventPayload,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, payload, payload.projectId, context)
  }

  /**
   * Emits a cluster event. The caller awaits the merged results and answers 422 on
   * failure, like the emitZoneEvent consumers, and only emits the delete after
   * every plugin cleaned up successfully (the caller must not have removed the
   * row yet).
   */
  async emitClusterEvent(
    event: ClusterEventName,
    payload: ClusterEventPayload,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, payload, null, context)
  }

  /**
   * Emits an adminRole event. Like cluster and zone events, the caller awaits the
   * merged results and answers 422 on failure; `adminRole.delete` is emitted before
   * the caller's delete transaction (listeners refetch the intact role by id).
   */
  async emitAdminRoleEvent(
    event: AdminRoleEventName,
    payload: AdminRoleEventPayload,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, payload, null, context)
  }

  // Emits a zone event. Zones have no project row: the log carries no project id
  // and the caller awaits the merged results to answer 422 on failure (legacy hooks
  // behavior on `POST`/`PUT`/`DELETE /zones`).
  async emitZoneEvent(
    event: ZoneEventName,
    zone: ZoneEventPayload,
    context: EventContext,
  ): Promise<PluginResults> {
    return this.emitAndLog(event, zone, null, context)
  }

  private async emitAndLog(
    event: string,
    payload: unknown,
    projectId: string | null,
    context: EventContext,
  ): Promise<PluginResults> {
    const start = process.hrtime.bigint()
    const responses = await this.eventEmitter.emitAsync(event, payload)
    const totalExecutionTime = Number(process.hrtime.bigint() - start) / 1_000_000

    const results = mergePluginResults(responses.filter(isPluginResults))
    this.logger.log(`${event} completed (projectId=${projectId}, services=${Object.keys(results).join(',') || 'none'})`)

    await this.logs.addLog({
      action: context.action,
      // The journal stores the whole event payload.
      data: formatEventLogData(payload, results, totalExecutionTime),
      userId: context.userId ?? null,
      requestId: context.requestId ?? null,
      projectId,
    })

    return results
  }

  /**
   * Reflects the listeners' outcome on the project row:
   * any KO result marks the project `failed`; a fully successful upsert marks it
   * `created` and records the provisioning version. `project.delete` results are
   * not written here: at emit time the row is not yet archived, and a success must
   * leave the status untouched (the archiving transaction owns it).
   */
  private async updateProjectStatus(
    event: ProjectEventName,
    projectId: string,
    results: PluginResults,
  ): Promise<void> {
    const failed = getFailedPlugins(results)

    if (failed.length) {
      this.logger.warn(`${event} marked project as failed (projectId=${projectId}, failed=${failed.join(',')})`)
      // Never overwrite `archived`: a replayed `project.delete` on an already
      // archived project is a retry of a cleanup that finished since, and its
      // stale KO must not resurrect the row.
      await this.prisma.project.updateMany({
        where: { id: projectId, status: { not: 'archived' } },
        data: { status: 'failed' },
      })
      return
    }

    if (event === 'project.upsert') {
      await this.prisma.project.update({
        where: { id: projectId },
        data: { status: 'created', lastSuccessProvisionningVersion: this.baseConfig.appVersion },
      })
    }
  }
}
