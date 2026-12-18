import type { ConfigType } from '@nestjs/config'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { trace } from '@opentelemetry/api'
import z from 'zod'
import { baseConfigFactory } from '../../../config/base.config'
import { vaultConfigFactory } from '../../../config/vault.config'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { VaultError, VaultHttpClientService } from './vault-http-client.service'
import { generateAppRoleSecretIdPath, generateGitlabMirrorCredPath, generateSecretGroupPath, generateSonarqubeCredPath, generateTechReadOnlyCredPath, isVaultNotFound } from './vault.utils'

export interface VaultSysPoliciesAclUpsertRequest {
  policy: string
}

export interface VaultSysMountCreateRequest {
  type: string
  config: {
    force_no_cache: boolean
  }
  options: {
    version: number
  }
}

export interface VaultSysMountTuneRequest {
  options: {
    version: number
  }
}

export interface VaultAuthApproleRoleUpsertRequest {
  secret_id_num_uses: string
  secret_id_ttl: string
  token_max_ttl: string
  token_num_uses: string
  token_ttl: string
  token_type: string
  token_policies: string[]
}

export interface VaultIdentityGroupUpsertRequest {
  name: string
  type: string
  policies: string[]
}

export interface VaultIdentityGroupAliasCreateRequest {
  name: string
  mount_accessor: string
  canonical_id: string
}

export const sonarqubeUserSecretSchema = z.object({
  SONAR_USERNAME: z.string(),
  SONAR_PASSWORD: z.string(),
  SONAR_TOKEN: z.string(),
})
export type SonarqubeUserSecret = z.infer<typeof sonarqubeUserSecretSchema>

export const mirrorUserSecretSchema = z.object({
  MIRROR_USER: z.string(),
  MIRROR_TOKEN: z.string(),
})
export type MirrorUserSecret = z.infer<typeof mirrorUserSecretSchema>

export const gitlabMirrorSecretSchema = z.object({
  GIT_INPUT_URL: z.string(),
  GIT_INPUT_USER: z.string(),
  GIT_INPUT_PASSWORD: z.string(),
  GIT_OUTPUT_URL: z.string(),
  GIT_OUTPUT_USER: z.string(),
  GIT_OUTPUT_PASSWORD: z.string(),
})
export type GitlabMirrorSecret = z.infer<typeof gitlabMirrorSecretSchema>

export interface GitlabMirrorGroupSecret {
  PROJECT_SLUG: string
  GIT_MIRROR_PROJECT_ID: string
  GIT_MIRROR_TOKEN: string
}

export type RegistryGroupSecret = Record<string, string>
export type NexusGroupSecret = Record<string, string>

export const vaultStringRecordSchema = z.record(z.string(), z.string())

export interface VaultSecret<T = any> {
  data: T
  metadata: VaultMetadata
}

export const vaultMetadataSchema = z.object({
  created_time: z.string(),
  version: z.number(),
}).passthrough()
export type VaultMetadata = z.infer<typeof vaultMetadataSchema>

export const vaultAuthMethodSchema = z.object({
  accessor: z.string().optional(),
  type: z.string(),
  description: z.string().optional(),
}).passthrough()
export type VaultAuthMethod = z.infer<typeof vaultAuthMethodSchema>

export const vaultSysAuthResponseSchema = z.object({
  data: z.record(z.string(), vaultAuthMethodSchema),
}).passthrough()
export type VaultSysAuthResponse = z.infer<typeof vaultSysAuthResponseSchema>

// `sys/mounts` returns one entry per mount path. Only the fields the console
// relies on are typed; Vault adds engine-specific keys (plugin_version,
// running_sha256, ...) that vary with the server version.
export const vaultSysMountSchema = z.object({
  accessor: z.string().optional(),
  type: z.string(),
  description: z.string().optional(),
  config: z.object({
    default_lease_ttl: z.number(),
    force_no_cache: z.boolean(),
    max_lease_ttl: z.number(),
  }).passthrough().optional(),
  options: z.record(z.string(), z.string()).nullish(),
  local: z.boolean().optional(),
  seal_wrap: z.boolean().optional(),
  external_entropy_access: z.boolean().optional(),
}).passthrough()
export type VaultSysMount = z.infer<typeof vaultSysMountSchema>

export const vaultSysMountsResponseSchema = z.object({
  data: z.record(z.string(), vaultSysMountSchema),
}).passthrough()
export type VaultSysMountsResponse = z.infer<typeof vaultSysMountsResponseSchema>

export const vaultIdentityGroupResponseSchema = z.object({
  data: z.object({
    id: z.string().optional(),
    name: z.string().optional(),
    alias: z.object({
      id: z.string().optional(),
      name: z.string().optional(),
    }).optional(),
  }).passthrough(),
}).passthrough()
export type VaultIdentityGroupResponse = z.infer<typeof vaultIdentityGroupResponseSchema>

// KV v2 read envelope. The content schema is mandatory: the secret type
// announced by a reader is the one Vault actually returned.
export function vaultSecretSchema<S extends z.ZodType>(dataSchema: S) {
  return z.object({
    data: z.object({
      data: dataSchema,
      metadata: vaultMetadataSchema,
    }).passthrough(),
  }).passthrough()
}

export const vaultListResponseSchema = z.object({
  data: z.object({
    keys: z.array(z.string()).optional(),
  }).passthrough(),
}).passthrough()
export type VaultListResponse = z.infer<typeof vaultListResponseSchema>

export const vaultRoleIdResponseSchema = z.object({
  data: z.object({
    role_id: z.string().optional(),
  }).passthrough(),
}).passthrough()
export type VaultRoleIdResponse = z.infer<typeof vaultRoleIdResponseSchema>

export const vaultSecretIdResponseSchema = z.object({
  data: z.object({
    secret_id: z.string().optional(),
  }).passthrough(),
}).passthrough()
export type VaultSecretIdResponse = z.infer<typeof vaultSecretIdResponseSchema>

@Injectable()
export class VaultClientService {
  private readonly logger = new Logger(VaultClientService.name)

  constructor(
    @Inject(vaultConfigFactory.KEY) private readonly vaultConfig: ConfigType<typeof vaultConfigFactory>,
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
    @Inject(VaultHttpClientService) private readonly http: VaultHttpClientService,
  ) {
  }

  @StartActiveSpan()
  async getKvData<S extends z.ZodType>(kvName: string, path: string, dataSchema: S): Promise<VaultSecret<z.infer<S>>> {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.kv.name', kvName)
    span?.setAttribute('vault.kv.path', path)
    this.logger.verbose(`Reading Vault KV data (kvName=${kvName}, path=${path})`)
    const response = await this.http.fetch(`${kvName}/data/${path}`, vaultSecretSchema(dataSchema))
    const secret = response?.data
    if (!secret?.data) {
      throw new VaultError('InvalidResponse', 'Missing "data" field', { method: 'GET', path: `${kvName}/data/${path}` })
    }
    return { data: secret.data, metadata: secret.metadata }
  }

  @StartActiveSpan()
  async ensureKvData<T = any>(kvName: string, path: string, body: { data: T }): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.kv.name', kvName)
    span?.setAttribute('vault.kv.path', path)
    this.logger.verbose(`Writing Vault KV data (kvName=${kvName}, path=${path})`)
    await this.http.send(`${kvName}/data/${path}`, { method: 'POST', body })
  }

  @StartActiveSpan()
  async read<S extends z.ZodType>(path: string, dataSchema: S): Promise<VaultSecret<z.infer<S>>> {
    this.logger.debug(`Reading Vault KV secret at ${path}`)
    return await this.getKvData(this.vaultConfig.kvName, path, dataSchema)
  }

  @StartActiveSpan()
  async readGitlabSecrets(projectSlug: string): Promise<Record<string, string>> {
    const fullPath = generateSecretGroupPath(this.baseConfig.projectsRootDir, projectSlug, 'GITLAB')
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', fullPath)
    const secret = await this.read(fullPath, vaultStringRecordSchema).catch((error: unknown) => {
      // A ParseError here means the stored group no longer matches the schema:
      // keep the signal instead of silently reading an empty group.
      this.logger.warn(`Vault secret group read failed, treating as empty (path=${fullPath}, error=${error instanceof Error ? error.message : String(error)})`)
      return null
    })
    return secret?.data ?? {}
  }

  @StartActiveSpan()
  async readProjectRobotRegistrySecrets(projectSlug: string): Promise<Record<string, string>> {
    // KV v2 cannot read a folder prefix: the REGISTRY group only exists as
    // per-robot leaves, and the UI surface is the project robot.
    const fullPath = generateSecretGroupPath(this.baseConfig.projectsRootDir, projectSlug, `REGISTRY/project-robot`)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', fullPath)
    const secret = await this.read(fullPath, vaultStringRecordSchema).catch((error: unknown) => {
      // A ParseError here means the stored group no longer matches the schema:
      // keep the signal instead of silently reading an empty group.
      this.logger.warn(`Vault secret group read failed, treating as empty (path=${fullPath}, error=${error instanceof Error ? error.message : String(error)})`)
      return null
    })
    return secret?.data ?? {}
  }

  @StartActiveSpan()
  async write<T = any>(data: T, path: string): Promise<void> {
    this.logger.debug(`Writing Vault KV secret at ${path}`)
    await this.ensureKvData(this.vaultConfig.kvName, path, { data })
  }

  @StartActiveSpan()
  async delete(path: string): Promise<void> {
    this.logger.debug(`Deleting Vault KV secret at ${path}`)
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.kv.path', path)
    return await this.deleteKvMetadata(this.vaultConfig.kvName, path)
  }

  @StartActiveSpan()
  async readGitlabMirrorCreds(projectSlug: string, repoName: string): Promise<VaultSecret<Partial<GitlabMirrorSecret>> | null> {
    const vaultCredsPath = generateGitlabMirrorCredPath(this.baseConfig.projectsRootDir, projectSlug, repoName)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('repo.name', repoName)
    span?.setAttribute('vault.kv.path', vaultCredsPath)
    this.logger.verbose(`Reading Vault GitLab mirror credentials (projectSlug=${projectSlug}, repoName=${repoName})`)
    return await this.read(vaultCredsPath, gitlabMirrorSecretSchema.partial()).catch((error) => {
      if (isVaultNotFound(error)) return null
      throw error
    })
  }

  @StartActiveSpan()
  async writeGitlabMirrorCreds(projectSlug: string, repoName: string, creds: Partial<GitlabMirrorSecret>): Promise<void> {
    const vaultCredsPath = generateGitlabMirrorCredPath(this.baseConfig.projectsRootDir, projectSlug, repoName)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('repo.name', repoName)
    span?.setAttribute('vault.kv.path', vaultCredsPath)
    this.logger.verbose(`Writing Vault GitLab mirror credentials (projectSlug=${projectSlug}, repoName=${repoName})`)
    await this.write(creds, vaultCredsPath)
  }

  @StartActiveSpan()
  async deleteGitlabMirrorCreds(projectSlug: string, repoName: string): Promise<void> {
    const vaultCredsPath = generateGitlabMirrorCredPath(this.baseConfig.projectsRootDir, projectSlug, repoName)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('repo.name', repoName)
    span?.setAttribute('vault.kv.path', vaultCredsPath)
    this.logger.verbose(`Deleting Vault GitLab mirror credentials (projectSlug=${projectSlug}, repoName=${repoName})`)
    await this.delete(vaultCredsPath).catch((error) => {
      if (isVaultNotFound(error)) return
      throw error
    })
  }

  @StartActiveSpan()
  async readTechnReadOnlyCreds(projectSlug: string): Promise<VaultSecret<MirrorUserSecret> | null> {
    const vaultPath = generateTechReadOnlyCredPath(this.baseConfig.projectsRootDir, projectSlug)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', vaultPath)
    return await this.read(vaultPath, mirrorUserSecretSchema).catch((error) => {
      if (isVaultNotFound(error)) return null
      throw error
    })
  }

  @StartActiveSpan()
  async writeTechReadOnlyCreds(projectSlug: string, creds: MirrorUserSecret): Promise<void> {
    const vaultPath = generateTechReadOnlyCredPath(this.baseConfig.projectsRootDir, projectSlug)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', vaultPath)
    await this.write(creds, vaultPath)
  }

  @StartActiveSpan()
  async readSonarqubeUser(projectSlug: string): Promise<VaultSecret<SonarqubeUserSecret> | null> {
    const vaultPath = generateSonarqubeCredPath(this.baseConfig.projectsRootDir, projectSlug)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', vaultPath)
    this.logger.verbose(`Reading Vault SonarQube user credentials (projectSlug=${projectSlug})`)
    return await this.read(vaultPath, sonarqubeUserSecretSchema).catch((error) => {
      if (isVaultNotFound(error)) return null
      throw error
    })
  }

  @StartActiveSpan()
  async writeSonarqubeUser(projectSlug: string, secret: SonarqubeUserSecret): Promise<void> {
    const vaultPath = generateSonarqubeCredPath(this.baseConfig.projectsRootDir, projectSlug)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', vaultPath)
    this.logger.verbose(`Writing Vault SonarQube user credentials (projectSlug=${projectSlug})`)
    await this.write(secret, vaultPath)
  }

  @StartActiveSpan()
  async deleteSonarqubeUser(projectSlug: string): Promise<void> {
    const vaultPath = generateSonarqubeCredPath(this.baseConfig.projectsRootDir, projectSlug)
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', vaultPath)
    this.logger.verbose(`Deleting Vault SonarQube user credentials (projectSlug=${projectSlug})`)
    await this.delete(vaultPath).catch((error) => {
      if (isVaultNotFound(error)) return
      throw error
    })
  }

  @StartActiveSpan()
  async writeMirrorTriggerToken(projectSlug: string, secret: Record<string, any>): Promise<void> {
    const vaultPath = generateSecretGroupPath(this.baseConfig.projectsRootDir, projectSlug, 'GITLAB')
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', projectSlug)
    span?.setAttribute('vault.kv.path', vaultPath)
    this.logger.verbose(`Writing Vault GitLab mirror trigger token (projectSlug=${projectSlug})`)
    await this.write(secret, vaultPath)
  }

  @StartActiveSpan()
  async deleteKvMetadata(kvName: string, path: string): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.kv.name', kvName)
    span?.setAttribute('vault.kv.path', path)
    try {
      await this.http.send(`${kvName}/metadata/${path}`, { method: 'DELETE' })
    } catch (error) {
      if (isVaultNotFound(error)) return
      throw error
    }
  }

  @StartActiveSpan()
  async listKvMetadata(kvName: string, path: string): Promise<string[]> {
    try {
      const span = trace.getActiveSpan()
      span?.setAttribute('vault.kv.name', kvName)
      span?.setAttribute('vault.kv.path', path)
      this.logger.verbose(`Listing Vault KV metadata (kvName=${kvName}, path=${path})`)
      const response = await this.http.fetch(`${kvName}/metadata/${path}`, vaultListResponseSchema, { method: 'LIST' })
      if (!response?.data?.keys) {
        throw new VaultError('InvalidResponse', 'Missing "data.keys" field', { method: 'LIST', path: `${kvName}/metadata/${path}` })
      }
      return response.data.keys
    } catch (error) {
      if (isVaultNotFound(error)) return []
      throw error
    }
  }

  @StartActiveSpan()
  async ensureSysPoliciesAcl(policyName: string, body: VaultSysPoliciesAclUpsertRequest): Promise<void> {
    this.logger.verbose(`Ensuring Vault ACL policy ${policyName}`)
    await this.http.send(`sys/policies/acl/${policyName}`, { method: 'POST', body })
  }

  @StartActiveSpan()
  async deleteSysPoliciesAcl(policyName: string): Promise<void> {
    this.logger.verbose(`Deleting Vault ACL policy ${policyName}`)
    await this.http.send(`sys/policies/acl/${policyName}`, { method: 'DELETE' })
  }

  @StartActiveSpan()
  async createSysMount(name: string, body: VaultSysMountCreateRequest): Promise<void> {
    this.logger.verbose(`Creating Vault mount ${name} (version=${body.options.version})`)
    await this.http.send(`sys/mounts/${name}`, { method: 'POST', body })
  }

  @StartActiveSpan()
  async listSysMounts(): Promise<Record<string, VaultSysMount>> {
    this.logger.verbose('Listing Vault mounts')
    const response = await this.http.fetch('sys/mounts', vaultSysMountsResponseSchema)
    return response?.data ?? {}
  }

  @StartActiveSpan()
  async tuneSysMount(name: string, body: VaultSysMountTuneRequest): Promise<void> {
    this.logger.verbose(`Tuning Vault mount ${name} (version=${body.options.version})`)
    await this.http.send(`sys/mounts/${name}/tune`, { method: 'POST', body })
  }

  @StartActiveSpan()
  async deleteSysMounts(name: string): Promise<void> {
    this.logger.verbose(`Deleting Vault mount ${name}`)
    await this.http.send(`sys/mounts/${name}`, { method: 'DELETE' })
  }

  @StartActiveSpan()
  async ensureAuthApproleRole(roleName: string, body: VaultAuthApproleRoleUpsertRequest): Promise<void> {
    this.logger.verbose(`Ensuring Vault AppRole ${roleName} (policies=${body.token_policies.length})`)
    await this.http.send(`auth/approle/role/${roleName}`, {
      method: 'POST',
      body,
    })
  }

  @StartActiveSpan()
  async deleteAuthApproleRole(roleName: string): Promise<void> {
    this.logger.verbose(`Deleting Vault AppRole ${roleName}`)
    await this.http.send(`auth/approle/role/${roleName}`, { method: 'DELETE' })
  }

  async getAuthApproleRoleRoleId(roleName: string) {
    const path = `auth/approle/role/${roleName}/role-id`
    this.logger.verbose(`Reading Vault AppRole role-id for ${roleName}`)
    const response = await this.http.fetch(path, vaultRoleIdResponseSchema)
    const roleId = response?.data?.role_id
    if (!roleId) {
      throw new VaultError('InvalidResponse', `Vault role-id not found for role ${roleName}`, { method: 'GET', path })
    }
    return roleId
  }

  @StartActiveSpan()
  async ensureAuthApproleRoleSecretId(roleName: string) {
    const kvPath = generateAppRoleSecretIdPath(this.baseConfig.projectsRootDir, roleName)
    const existing = await this.read(kvPath, z.object({ secret_id: z.string().min(1) })).catch(() => null)
    if (existing) {
      this.logger.verbose(`Reusing Vault AppRole secret-id for ${roleName}`)
      return existing.data.secret_id
    }
    const path = `auth/approle/role/${roleName}/secret-id`
    this.logger.verbose(`Creating Vault AppRole secret-id for ${roleName}`)
    const response = await this.http.fetch(path, vaultSecretIdResponseSchema, { method: 'POST' })
    const secretId = response?.data?.secret_id
    if (!secretId) {
      throw new VaultError('InvalidResponse', `Vault secret-id not generated for role ${roleName}`, { method: 'POST', path })
    }
    await this.write({ secret_id: secretId }, kvPath)
    return secretId
  }

  async getSysAuth(): Promise<Record<string, VaultAuthMethod>> {
    this.logger.verbose('Listing Vault auth methods')
    const response = await this.http.fetch('sys/auth', vaultSysAuthResponseSchema)
    return response?.data ?? {}
  }

  @StartActiveSpan()
  async ensureIdentityGroupName(groupName: string, body: VaultIdentityGroupUpsertRequest): Promise<void> {
    this.logger.verbose(`Ensuring Vault identity group ${groupName} (policies=${body.policies.length})`)
    await this.http.send(`identity/group/name/${groupName}`, {
      method: 'POST',
      body,
    })
  }

  @StartActiveSpan()
  async getIdentityGroupName(groupName: string): Promise<VaultIdentityGroupResponse> {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.identity.group.name', groupName)
    const path = `identity/group/name/${groupName}`
    const response = await this.http.fetch(path, vaultIdentityGroupResponseSchema)
    if (!response) throw new VaultError('InvalidResponse', 'Empty response', { method: 'GET', path })
    return response
  }

  @StartActiveSpan()
  async deleteIdentityGroupName(groupName: string): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.identity.group.name', groupName)
    this.logger.verbose(`Deleting Vault identity group ${groupName}`)
    await this.http.send(`identity/group/name/${groupName}`, { method: 'DELETE' })
  }

  @StartActiveSpan()
  async createIdentityGroupAlias(body: VaultIdentityGroupAliasCreateRequest): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.identity.group.alias', body.name)
    this.logger.verbose(`Creating Vault identity group alias (aliasName=${body.name}, canonicalId=${body.canonical_id})`)
    await this.http.send('identity/group-alias', { method: 'POST', body })
  }
}
