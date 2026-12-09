import { Inject, Injectable } from '@nestjs/common'
import z from 'zod'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { NexusHttpClientService } from './nexus-http-client.service'
import { ensure, isNexusNotFound } from './nexus.utils'

const nexusRepositoryStorageSchema = z.object({
  blobStoreName: z.string(),
  strictContentTypeValidation: z.boolean(),
  writePolicy: z.string().optional(),
}).passthrough()

const nexusRepositoryCleanupSchema = z.object({
  policyNames: z.array(z.string()),
}).passthrough()

const nexusRepositoryComponentSchema = z.object({
  proprietaryComponents: z.boolean(),
}).passthrough()

const nexusRepositoryGroupSchema = z.object({
  memberNames: z.array(z.string()),
}).passthrough()

export const nexusMavenHostedRepositorySchema = z.object({
  name: z.string(),
  online: z.boolean(),
  storage: nexusRepositoryStorageSchema.extend({ writePolicy: z.string() }),
  cleanup: nexusRepositoryCleanupSchema.optional(),
  component: nexusRepositoryComponentSchema,
  maven: z.object({
    versionPolicy: z.string(),
    layoutPolicy: z.string(),
    contentDisposition: z.string(),
  }).passthrough(),
}).passthrough()
export type NexusMavenHostedRepository = z.infer<typeof nexusMavenHostedRepositorySchema>

export interface NexusMavenHostedRepositoryUpsertRequest extends NexusMavenHostedRepository {}

export const nexusMavenGroupRepositorySchema = z.object({
  name: z.string(),
  online: z.boolean(),
  storage: nexusRepositoryStorageSchema,
  group: nexusRepositoryGroupSchema,
}).passthrough()
export type NexusMavenGroupRepository = z.infer<typeof nexusMavenGroupRepositorySchema>

export interface NexusMavenGroupRepositoryUpsertRequest extends NexusMavenGroupRepository {}

export const nexusNpmHostedRepositorySchema = z.object({
  name: z.string(),
  online: z.boolean(),
  storage: nexusRepositoryStorageSchema.extend({ writePolicy: z.string() }),
  cleanup: nexusRepositoryCleanupSchema.optional(),
  component: nexusRepositoryComponentSchema,
}).passthrough()
export type NexusNpmHostedRepository = z.infer<typeof nexusNpmHostedRepositorySchema>

export interface NexusNpmHostedRepositoryUpsertRequest extends NexusNpmHostedRepository {}

export const nexusNpmGroupRepositorySchema = z.object({
  name: z.string(),
  online: z.boolean(),
  storage: nexusRepositoryStorageSchema,
  group: nexusRepositoryGroupSchema,
}).passthrough()
export type NexusNpmGroupRepository = z.infer<typeof nexusNpmGroupRepositorySchema>

export interface NexusNpmGroupRepositoryUpsertRequest extends NexusNpmGroupRepository {}

const nexusRepositoryViewPrivilegeSchema = z.object({
  name: z.string(),
  description: z.string(),
  actions: z.array(z.string()),
  format: z.string(),
  repository: z.string(),
}).passthrough()
type NexusRepositoryViewPrivilege = z.infer<typeof nexusRepositoryViewPrivilegeSchema>

interface NexusRepositoryViewPrivilegeUpsertRequest extends NexusRepositoryViewPrivilege {}

export const nexusPrivilegeSchema = nexusRepositoryViewPrivilegeSchema.extend({
  type: z.string().optional(),
})
export type NexusPrivilege = z.infer<typeof nexusPrivilegeSchema>

export const nexusRoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  privileges: z.array(z.string()),
  source: z.string().optional(),
  roles: z.array(z.string()).optional(),
  description: z.string().optional(),
}).passthrough()
export type NexusRole = z.infer<typeof nexusRoleSchema>

interface NexusRoleCreateRequest extends NexusRole {
  description: string
}

interface NexusRoleUpdateRequest extends NexusRole {}

interface NexusUserCreateRequest {
  userId: string
  firstName: string
  lastName: string
  emailAddress: string
  password: string
  status: string
  roles: string[]
}

export const nexusUserListSchema = z.array(z.object({ userId: z.string() }).passthrough())

@Injectable()
export class NexusClientService {
  constructor(
    @Inject(NexusHttpClientService) private readonly http: NexusHttpClientService,
  ) {}

  @StartActiveSpan()
  async getRepositoriesMavenHosted(name: string) {
    try {
      const res = await this.http.fetch(`repositories/maven/hosted/${name}`, nexusMavenHostedRepositorySchema)
      return res.data
    } catch (error) {
      if (isNexusNotFound(error)) return null
      throw error
    }
  }

  @StartActiveSpan()
  async ensureRepositoriesMavenHosted(body: NexusMavenHostedRepositoryUpsertRequest): Promise<NexusMavenHostedRepository | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('repositories/maven/hosted', { method: 'POST', body })
        return undefined
      },
      reload: async () => await this.getRepositoriesMavenHosted(body.name) ?? undefined,
    })
  }

  @StartActiveSpan()
  async updateRepositoriesMavenHosted(name: string, body: NexusMavenHostedRepositoryUpsertRequest) {
    await this.http.send(`repositories/maven/hosted/${name}`, { method: 'PUT', body })
  }

  @StartActiveSpan()
  async ensureRepositoriesMavenGroup(body: NexusMavenGroupRepositoryUpsertRequest): Promise<NexusMavenGroupRepository | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('repositories/maven/group', { method: 'POST', body })
        return undefined
      },
      reload: async () => await this.getRepositoriesMavenGroup(body.name) ?? undefined,
    })
  }

  @StartActiveSpan()
  async updateRepositoriesMavenGroup(name: string, body: NexusMavenGroupRepositoryUpsertRequest) {
    await this.http.send(`repositories/maven/group/${name}`, { method: 'PUT', body })
  }

  @StartActiveSpan()
  async getRepositoriesMavenGroup(name: string) {
    try {
      const res = await this.http.fetch(`repositories/maven/group/${name}`, nexusMavenGroupRepositorySchema)
      return res.data
    } catch (error) {
      if (isNexusNotFound(error)) return null
      throw error
    }
  }

  @StartActiveSpan()
  async getRepositoriesNpmHosted(name: string) {
    try {
      const res = await this.http.fetch(`repositories/npm/hosted/${name}`, nexusNpmHostedRepositorySchema)
      return res.data
    } catch (error) {
      if (isNexusNotFound(error)) return null
      throw error
    }
  }

  @StartActiveSpan()
  async ensureRepositoriesNpmHosted(body: NexusNpmHostedRepositoryUpsertRequest): Promise<NexusNpmHostedRepository | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('repositories/npm/hosted', { method: 'POST', body })
        return undefined
      },
      reload: async () => await this.getRepositoriesNpmHosted(body.name) ?? undefined,
    })
  }

  @StartActiveSpan()
  async updateRepositoriesNpmHosted(name: string, body: NexusNpmHostedRepositoryUpsertRequest) {
    await this.http.send(`repositories/npm/hosted/${name}`, { method: 'PUT', body })
  }

  @StartActiveSpan()
  async getRepositoriesNpmGroup(name: string): Promise<NexusNpmGroupRepository | null> {
    try {
      const res = await this.http.fetch(`repositories/npm/group/${name}`, nexusNpmGroupRepositorySchema)
      return res.data
    } catch (error) {
      if (isNexusNotFound(error)) return null
      throw error
    }
  }

  @StartActiveSpan()
  async ensureRepositoriesNpmGroup(body: NexusNpmGroupRepositoryUpsertRequest): Promise<NexusNpmGroupRepository | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('repositories/npm/group', { method: 'POST', body })
        return undefined
      },
      reload: async () => await this.getRepositoriesNpmGroup(body.name) ?? undefined,
    })
  }

  @StartActiveSpan()
  async updateRepositoriesNpmGroup(name: string, body: NexusNpmGroupRepositoryUpsertRequest) {
    await this.http.send(`repositories/npm/group/${name}`, { method: 'PUT', body })
  }

  @StartActiveSpan()
  async getSecurityPrivileges(name: string): Promise<NexusPrivilege | null> {
    try {
      const res = await this.http.fetch(`security/privileges/${name}`, nexusPrivilegeSchema)
      return res.data
    } catch (error) {
      if (isNexusNotFound(error)) return null
      throw error
    }
  }

  @StartActiveSpan()
  async ensureSecurityPrivilegesRepositoryView(body: NexusRepositoryViewPrivilegeUpsertRequest): Promise<NexusPrivilege | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('security/privileges/repository-view', { method: 'POST', body })
        return undefined
      },
      reload: async () => await this.getSecurityPrivileges(body.name) ?? undefined,
    })
  }

  @StartActiveSpan()
  async updateSecurityPrivilegesRepositoryView(name: string, body: NexusRepositoryViewPrivilegeUpsertRequest) {
    await this.http.send(`security/privileges/repository-view/${name}`, { method: 'PUT', body })
  }

  @StartActiveSpan()
  async deleteSecurityPrivileges(name: string) {
    try {
      await this.http.send(`security/privileges/${name}`, { method: 'DELETE' })
    } catch (error) {
      if (isNexusNotFound(error)) return
      throw error
    }
  }

  @StartActiveSpan()
  async getSecurityRoles(id: string): Promise<NexusRole | null> {
    try {
      const res = await this.http.fetch(`security/roles/${id}`, nexusRoleSchema)
      return res.data
    } catch (error) {
      if (isNexusNotFound(error)) return null
      throw error
    }
  }

  @StartActiveSpan()
  async ensureSecurityRoles(body: NexusRoleCreateRequest): Promise<NexusRole | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('security/roles', { method: 'POST', body })
        return undefined
      },
      reload: async () => await this.getSecurityRoles(body.id) ?? undefined,
    })
  }

  @StartActiveSpan()
  async updateSecurityRoles(id: string, body: NexusRoleUpdateRequest) {
    await this.http.send(`security/roles/${id}`, { method: 'PUT', body })
  }

  @StartActiveSpan()
  async deleteSecurityRoles(id: string) {
    try {
      await this.http.send(`security/roles/${id}`, { method: 'DELETE' })
    } catch (error) {
      if (isNexusNotFound(error)) return
      throw error
    }
  }

  @StartActiveSpan()
  async getSecurityUsers(userId: string): Promise<{ userId: string }[]> {
    const query = new URLSearchParams({ userId }).toString()
    const res = await this.http.fetch(`security/users?${query}`, nexusUserListSchema)
    return res.data ?? []
  }

  @StartActiveSpan()
  async updateSecurityUsersChangePassword(userId: string, password: string) {
    await this.http.send(`security/users/${userId}/change-password`, {
      method: 'PUT',
      body: password,
      headers: { 'Content-Type': 'text/plain' },
    })
  }

  @StartActiveSpan()
  async ensureSecurityUsers(body: NexusUserCreateRequest): Promise<{ userId: string } | undefined> {
    return ensure({
      create: async () => {
        await this.http.send('security/users', { method: 'POST', body })
        return undefined
      },
      reload: async () => {
        const users = await this.getSecurityUsers(body.userId)
        return users.find(user => user.userId === body.userId)
      },
    })
  }

  @StartActiveSpan()
  async deleteSecurityUsers(userId: string) {
    try {
      await this.http.send(`security/users/${userId}`, { method: 'DELETE' })
    } catch (error) {
      if (isNexusNotFound(error)) return
      throw error
    }
  }

  @StartActiveSpan()
  async deleteRepositoriesByName(name: string) {
    try {
      await this.http.send(`repositories/${name}`, { method: 'DELETE' })
    } catch (error) {
      if (isNexusNotFound(error)) return
      throw error
    }
  }
}
