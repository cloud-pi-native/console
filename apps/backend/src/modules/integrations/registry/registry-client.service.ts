import type { RegistryQuery, RegistryResponse } from './registry-http-client.service'
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import z from 'zod'
import { RegistryHttpClientService } from './registry-http-client.service'
import { ROBOT_LIST_PAGE_SIZE } from './registry.constants'
import { ensure, isRegistryConflict } from './registry.utils'

export const roAccess: HarborAccess[] = [
  { resource: 'repository', action: 'pull' },
  { resource: 'artifact', action: 'read' },
]

export const rwAccess: HarborAccess[] = [
  ...roAccess,
  { resource: 'repository', action: 'list' },
  { resource: 'tag', action: 'list' },
  { resource: 'artifact', action: 'list' },
  { resource: 'scan', action: 'create' },
  { resource: 'scan', action: 'stop' },
  { resource: 'repository', action: 'push' },
  { resource: 'artifact-label', action: 'create' },
  { resource: 'artifact-label', action: 'delete' },
  { resource: 'tag', action: 'create' },
  { resource: 'tag', action: 'delete' },
]

export interface HarborAccess {
  resource: string
  action: string
}

export const harborProjectSchema = z.object({
  project_id: z.number().optional(),
  metadata: z.object({
    retention_id: z.union([z.number(), z.string()]).nullish(),
  }).passthrough().optional(),
}).passthrough()
export type HarborProject = z.infer<typeof harborProjectSchema>

export const harborRobotSchema = z.object({
  id: z.number().nullish(),
  name: z.string().nullish(),
  duration: z.number().nullish(),
  disable: z.boolean().optional(),
}).passthrough()
export type HarborRobot = z.infer<typeof harborRobotSchema>

export const harborRobotCreatedSchema = z.object({
  id: z.number().optional(),
  name: z.string(),
  secret: z.string(),
}).passthrough()
export type HarborRobotCreated = z.infer<typeof harborRobotCreatedSchema>

export const harborMemberSchema = z.object({
  id: z.number().optional(),
  entity_name: z.string().optional(),
  entity_type: z.string().optional(),
  role_id: z.number().optional(),
}).passthrough()
export type HarborMember = z.infer<typeof harborMemberSchema>

export interface HarborGroupMemberRequest {
  role_id: number
  member_group: {
    group_name: string
    group_type: number
  }
}

export const harborRepositorySchema = z.object({
  name: z.string().optional(),
}).passthrough()
export type HarborRepository = z.infer<typeof harborRepositorySchema>

export const harborRetentionCreatedSchema = z.object({
  id: z.number().optional(),
}).passthrough()

export const harborProjectQuotaSchema = z.object({
  ref: z.object({ id: z.number().optional() }).passthrough().optional(),
  hard: z.object({ storage: z.number().optional() }).passthrough().optional(),
}).passthrough()
export type HarborProjectQuota = z.infer<typeof harborProjectQuotaSchema>

export const emptyResponseSchema = z.null()

export interface HarborRobotPermission {
  namespace: string
  kind: 'project'
  access: HarborAccess[]
}

export interface HarborRobotCreateRequest {
  name: string
  duration: number
  description: string
  disable: boolean
  level: 'project'
  permissions: HarborRobotPermission[]
}

export interface HarborRetentionRule {
  disabled: boolean
  action: 'retain'
  template: string
  params: Record<string, number>
  tag_selectors: Array<{ kind: string, decoration: string, pattern: string }>
  scope_selectors: {
    repository: Array<{ kind: string, decoration: string, pattern: string }>
  }
}

export interface HarborRetentionPolicy {
  algorithm: 'or' | 'and'
  scope: { level: 'project', ref: number }
  rules: HarborRetentionRule[]
  trigger: {
    kind: 'Schedule'
    settings: { cron?: string }
    references: unknown[]
  }
}

@Injectable()
export class RegistryClientService {
  constructor(
    @Inject(RegistryHttpClientService) private readonly http: RegistryHttpClientService,
  ) {}

  async getProjectByName(projectName: string): Promise<RegistryResponse<HarborProject>> {
    return this.http.fetch(`projects/${encodeURIComponent(projectName)}`, harborProjectSchema, {
      method: 'GET',
      headers: { 'X-Is-Resource-Name': 'true' },
    })
  }

  async ensureProject(projectName: string, storageLimit: number) {
    return ensure<HarborProject>({
      create: () => this.http.fetch('projects', harborProjectSchema, {
        method: 'POST',
        body: {
          project_name: projectName,
          metadata: { auto_scan: 'true' },
          storage_limit: storageLimit,
        },
      }),
      reload: async () => {
        // 201 returns an empty body: fetch by name to obtain the id.
        const response = await this.getProjectByName(projectName)
        if (response.status !== HttpStatus.OK || !response.data) {
          throw new Error(`Harbor get project failed (${response.status})`)
        }
        return response.data
      },
    })
  }

  async deleteProjectByName(projectName: string) {
    return this.http.fetch(`projects/${encodeURIComponent(projectName)}`, emptyResponseSchema, {
      method: 'DELETE',
      headers: { 'X-Is-Resource-Name': 'true' },
    })
  }

  getRepositories(projectName: string): AsyncGenerator<HarborRepository> {
    return this.paginate(`projects/${encodeURIComponent(projectName)}/repositories`, harborRepositorySchema)
  }

  async deleteRepository(projectName: string, repositoryName: string) {
    return this.http.fetch(`projects/${encodeURIComponent(projectName)}/repositories/${encodeURIComponent(repositoryName)}`, emptyResponseSchema, {
      method: 'DELETE',
    })
  }

  async listQuotas(projectId: number) {
    return this.http.fetch(`quotas?reference_id=${encodeURIComponent(String(projectId))}`, z.array(harborProjectQuotaSchema), {
      method: 'GET',
    })
  }

  async updateQuota(projectId: number, storageLimit: number) {
    return this.http.fetch(`quotas/${encodeURIComponent(String(projectId))}`, harborProjectQuotaSchema.nullish(), {
      method: 'PUT',
      body: {
        hard: {
          storage: storageLimit,
        },
      },
    })
  }

  async getGroupMembers(projectName: string) {
    return this.http.fetch(`projects/${encodeURIComponent(projectName)}/members`, z.array(harborMemberSchema), {
      method: 'GET',
      headers: { 'X-Is-Resource-Name': 'true' },
    })
  }

  async ensureGroupMember(projectName: string, body: HarborGroupMemberRequest) {
    await ensure({
      create: () => this.http.fetch(`projects/${encodeURIComponent(projectName)}/members`, harborMemberSchema.nullish(), {
        method: 'POST',
        headers: { 'X-Is-Resource-Name': 'true' },
        body,
      }),
      reload: async () => {
        // Re-listing proves the raced membership exists.
        const members = await this.getGroupMembers(projectName)
        if (members.status !== HttpStatus.OK || !members.data) return undefined
        return members.data.find(member => member?.entity_name === body.member_group.group_name)
      },
    })
  }

  async removeGroupMember(projectName: string, memberId: number) {
    return this.http.fetch(`projects/${encodeURIComponent(projectName)}/members/${encodeURIComponent(String(memberId))}`, emptyResponseSchema, {
      method: 'DELETE',
      headers: { 'X-Is-Resource-Name': 'true' },
    })
  }

  getProjectRobots(projectId: number): AsyncGenerator<HarborRobot> {
    return this.paginate('robots', harborRobotSchema, {
      q: `Level=project,ProjectID=${projectId}`,
    })
  }

  async ensureRobot(body: HarborRobotCreateRequest): Promise<HarborRobotCreated | undefined> {
    const created = await this.http.fetch('robots', harborRobotCreatedSchema, {
      method: 'POST',
      body,
    })
    if (isRegistryConflict(created)) {
      // The raced robot belongs to the concurrent run that owns its secret —
      // never rotate here; service-level rotation stays the explicit path.
      return undefined
    }
    if (created.status >= HttpStatus.BAD_REQUEST || !created.data) {
      throw new Error(`Harbor create robot failed (${created.status})`)
    }
    return created.data
  }

  async updateRobot(robotId: number, body: HarborRobotCreateRequest): Promise<RegistryResponse> {
    const updated = await this.http.fetch(`robots/${encodeURIComponent(String(robotId))}`, harborRobotSchema.nullish(), {
      method: 'PUT',
      body,
    })
    if (updated.status >= HttpStatus.BAD_REQUEST) {
      throw new Error(`Harbor update robot failed (${updated.status})`)
    }
    return updated
  }

  async deleteRobot(robotId: number): Promise<RegistryResponse> {
    const deleted = await this.http.fetch(`robots/${encodeURIComponent(String(robotId))}`, emptyResponseSchema, {
      method: 'DELETE',
    })
    // A 404 proves the robot is gone; anything else >= 300 must not look like a
    // successful revocation to callers that destroy the vault secret after it.
    if (deleted.status !== HttpStatus.NOT_FOUND && deleted.status >= HttpStatus.AMBIGUOUS) {
      throw new Error(`Harbor delete robot failed (${deleted.status})`)
    }
    return deleted
  }

  async getRetentionId(projectName: string): Promise<number | null> {
    const project = await this.getProjectByName(projectName)
    if (project.status !== 200 || !project.data) return null
    const raw = project.data?.metadata?.retention_id
    if (raw == null) return null
    const retentionId = Number(raw)
    return Number.isFinite(retentionId) ? retentionId : null
  }

  async ensureRetention(projectName: string, body: HarborRetentionPolicy): Promise<void> {
    // Harbor keeps a single retention policy per project; a re-sync must not
    // issue a second create. Reconcile the existing policy in place when it exists.
    let retentionId = await this.getRetentionId(projectName)
    if (retentionId === null) {
      const created = await this.createRetention(body)
      if (created.status < HttpStatus.BAD_REQUEST) return
      // A racing sync likely created the policy between our read and create
      // (Harbor signals the duplicate with 400 BAD_REQUEST): re-read its id.
      retentionId = await this.getRetentionId(projectName)
      if (retentionId === null) {
        throw new Error(`Harbor request failed (${created.status})`)
      }
    }
    const updated = await this.updateRetention(retentionId, body)
    if (updated.status >= HttpStatus.BAD_REQUEST) {
      throw new Error(`Harbor retention policy failed (${updated.status})`)
    }
  }

  async createRetention(body: HarborRetentionPolicy) {
    return this.http.fetch('retentions', harborRetentionCreatedSchema, {
      method: 'POST',
      body,
    })
  }

  async updateRetention(retentionId: number, body: HarborRetentionPolicy) {
    return this.http.fetch(`retentions/${encodeURIComponent(String(retentionId))}`, emptyResponseSchema, {
      method: 'PUT',
      body,
    })
  }

  private async* paginate<S extends z.ZodType>(path: string, schema: S, query?: RegistryQuery): AsyncGenerator<z.infer<S>> {
    for (let page = 1; ; page++) {
      const response = await this.http.fetch(path, z.array(schema), {
        method: 'GET',
        query: { ...query, page, page_size: ROBOT_LIST_PAGE_SIZE },
      })
      // A 404 proves absence; a 5xx mid-listing must not be reported as an
      // empty list — callers cannot tell a proven absence from a failure.
      if (response.status === HttpStatus.NOT_FOUND) return
      if (response.status !== HttpStatus.OK) {
        throw new Error(`Harbor list failed (${path}, ${response.status})`)
      }
      if (!response.data?.length) return
      yield* response.data
      if (response.data.length < ROBOT_LIST_PAGE_SIZE) return
    }
  }
}
