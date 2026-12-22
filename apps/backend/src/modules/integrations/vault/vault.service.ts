import type { ConfigType } from '@nestjs/config'
import type { ProjectEventPayload, ZoneEventPayload } from '../../core/events/app-events.service'
import type { RequiredPluginResult } from '../../core/plugin/plugin.utils'
import type { ProjectWithDetails, ZoneWithDetails } from './vault-datastore.service'
import { evictionSet } from '@cpn-console/shared'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { trace } from '@opentelemetry/api'
import { baseConfigFactory } from '../../../config/base.config'
import { vaultConfigFactory } from '../../../config/vault.config'
import { capturePluginResult } from '../../core/plugin/plugin.utils'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { VaultClientService } from './vault-client.service'
import { VaultDatastoreService } from './vault-datastore.service'
import { VaultRequestError } from './vault-http-client.service'
import {
  ADMIN_GROUP_PATH_PLUGIN_KEY,
  AUDITOR_GROUP_PATH_PLUGIN_KEY,
  BASE_MAINTAINER_PROJECT_GROUP_PATH_SUFFIX,
  CONSOLE_ADMIN_GROUP_NAME,
  CONSOLE_READONLY_GROUP_NAME,
  CONSOLE_SECURITY_GROUP_NAME,
  DEFAULT_ADMIN_GROUP_PATH,
  DEFAULT_AUDITOR_GROUP_PATH,
  DEFAULT_PROJECT_DEVELOPER_GROUP_PATH_SUFFIX,
  DEFAULT_PROJECT_DEVOPS_GROUP_PATH_SUFFIX,
  DEFAULT_PROJECT_MAINTAINER_GROUP_PATH_SUFFIX,
  DEFAULT_PROJECT_REPORTER_GROUP_PATH_SUFFIX,
  DEFAULT_PROJECT_SECURITY_GROUP_PATH_SUFFIX,
  DEFAULT_SECURITY_GROUP_PATH,
  PLATFORM_ADMIN_POLICY_NAME,
  PLATFORM_READONLY_POLICY_NAME,
  PLATFORM_SECURITY_POLICY_NAME,
  PLUGIN_NAME,
  PROJECT_DEVELOPER_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PROJECT_DEVOPS_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PROJECT_MAINTAINER_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PROJECT_REPORTER_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PROJECT_SECURITY_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  SECURITY_GROUP_PATH_PLUGIN_KEY,
} from './vault.constants'
import { generateAppRoleSecretIdPath, generateProjectPath, isVaultBadRequest, isVaultNotFound } from './vault.utils'

type ProjectScope = 'admin' | 'devops' | 'developer' | 'readonly' | 'security'

@Injectable()
export class VaultService {
  private readonly logger = new Logger(VaultService.name)

  constructor(
    @Inject(vaultConfigFactory.KEY) private readonly vaultConfig: ConfigType<typeof vaultConfigFactory>,
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
    @Inject(VaultDatastoreService) private readonly datastore: VaultDatastoreService,
    @Inject(VaultClientService) private readonly client: VaultClientService,
  ) {
    this.logger.log('VaultService initialized')
  }

  @OnEvent('project.upsert')
  @OnEvent('repository.upsert')
  @OnEvent('repository.delete')
  async handleUpsert(payload: ProjectEventPayload): Promise<RequiredPluginResult<'vault'>> {
    return capturePluginResult('vault', async () => {
      const project = await this.datastore.getProject(payload.projectId)
      if (!project) {
        this.logger.warn(`project event skipped: project not found (projectId=${payload.projectId})`)
        return
      }
      return this.syncProject(project)
    })
  }

  @StartActiveSpan()
  private async syncProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.log(`Handling a project upsert event for ${project.slug}`)
    await this.ensureProject(project)
    this.logger.log(`Vault project sync completed for ${project.slug}`)
  }

  @OnEvent('project.delete')
  async handleDelete(payload: ProjectEventPayload): Promise<RequiredPluginResult<'vault'>> {
    return capturePluginResult('vault', async () => {
      const project = await this.datastore.getProject(payload.projectId)
      if (!project) {
        this.logger.warn(`project event skipped: project not found (projectId=${payload.projectId})`)
        return
      }
      return this.cleanupProject(project)
    })
  }

  @StartActiveSpan()
  private async cleanupProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.log(`Handling a project delete event for ${project.slug}`)
    await Promise.all([
      this.deleteProject(project),
      this.deleteProjectSecrets(project.slug),
    ])
    this.logger.log(`Vault project cleanup completed for ${project.slug}`)
  }

  @OnEvent('zone.upsert')
  async handleUpsertZone(payload: ZoneEventPayload): Promise<RequiredPluginResult<'vault'>> {
    return capturePluginResult('vault', () => this.syncZone(payload))
  }

  @StartActiveSpan()
  private async syncZone(payload: ZoneEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.id', payload.id)
    const zone = await this.datastore.getZoneById(payload.id)
    if (!zone) {
      this.logger.warn(`zone.upsert skipped: zone not found (zoneId=${payload.id})`)
      return
    }
    this.logger.log(`Handling a zone upsert event for ${zone.slug}`)
    await this.ensureZone(zone.slug)
    this.logger.log(`Vault zone sync completed for ${zone.slug}`)
  }

  @OnEvent('zone.delete')
  async handleDeleteZone(payload: ZoneEventPayload): Promise<RequiredPluginResult<'vault'>> {
    return capturePluginResult('vault', () => this.cleanupZone(payload))
  }

  @StartActiveSpan()
  private async cleanupZone(payload: ZoneEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.id', payload.id)
    const zone = await this.datastore.getZoneById(payload.id)
    if (!zone) {
      this.logger.warn(`zone.delete skipped: zone not found (zoneId=${payload.id})`)
      return
    }
    this.logger.log(`Handling a zone delete event for ${zone.slug}`)
    await this.deleteZone(zone.slug)
    this.logger.log(`Vault zone cleanup completed for ${zone.slug}`)
  }

  // @Cron(CronExpression.EVERY_HOUR)
  @StartActiveSpan()
  async handleCron() {
    const span = trace.getActiveSpan()
    this.logger.log('Starting Vault reconciliation')
    const [projects, zones] = await Promise.all([
      this.datastore.getAllProjects(),
      this.datastore.getAllZones(),
    ])

    span?.setAttributes({
      'vault.projects.count': projects.length,
      'vault.zones.count': zones.length,
    })
    this.logger.log(`Loaded state for Vault reconciliation (projects=${projects.length}, zones=${zones.length})`)
    await Promise.all([
      this.reconcileProjects(projects),
      this.reconcileZones(zones),
    ])
    this.logger.log(`Vault reconciliation completed (projects=${projects.length} zones=${zones.length})`)
  }

  @StartActiveSpan()
  private async reconcileProjects(projects: ProjectWithDetails[]) {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.projects.count', projects.length)
    this.logger.verbose(`Reconciling Vault projects (count=${projects.length})`)
    await Promise.all(projects.map(p => this.reconcileProject(p)))
  }

  @StartActiveSpan()
  private async reconcileProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.verbose(`Reconciling Vault project ${project.slug}`)
    await this.ensureProject(project)
  }

  private async getAdminOrProjectPluginConfig(project: ProjectWithDetails, key: string): Promise<string | undefined> {
    const adminPluginConfig = await this.datastore.getAdminPluginConfig(PLUGIN_NAME, key)
    if (adminPluginConfig) return adminPluginConfig
    return project.plugins?.find(p => p.pluginName === PLUGIN_NAME && p.key === key)?.value
  }

  private async getAdminGroupPath(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, ADMIN_GROUP_PATH_PLUGIN_KEY) ?? DEFAULT_ADMIN_GROUP_PATH
  }

  private async getAuditorGroupPath(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, AUDITOR_GROUP_PATH_PLUGIN_KEY) ?? DEFAULT_AUDITOR_GROUP_PATH
  }

  private async getSecurityGroupPath(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, SECURITY_GROUP_PATH_PLUGIN_KEY) ?? DEFAULT_SECURITY_GROUP_PATH
  }

  private async getProjectMaintainerGroupPathSuffix(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, PROJECT_MAINTAINER_GROUP_PATH_SUFFIX_PLUGIN_KEY) ?? DEFAULT_PROJECT_MAINTAINER_GROUP_PATH_SUFFIX
  }

  private async getProjectDevopsGroupPathSuffix(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, PROJECT_DEVOPS_GROUP_PATH_SUFFIX_PLUGIN_KEY) ?? DEFAULT_PROJECT_DEVOPS_GROUP_PATH_SUFFIX
  }

  private async getProjectDeveloperGroupPathSuffix(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, PROJECT_DEVELOPER_GROUP_PATH_SUFFIX_PLUGIN_KEY) ?? DEFAULT_PROJECT_DEVELOPER_GROUP_PATH_SUFFIX
  }

  private async getProjectReporterGroupPathSuffix(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, PROJECT_REPORTER_GROUP_PATH_SUFFIX_PLUGIN_KEY) ?? DEFAULT_PROJECT_REPORTER_GROUP_PATH_SUFFIX
  }

  private async getProjectSecurityGroupPathSuffix(project: ProjectWithDetails) {
    return await this.getAdminOrProjectPluginConfig(project, PROJECT_SECURITY_GROUP_PATH_SUFFIX_PLUGIN_KEY) ?? DEFAULT_PROJECT_SECURITY_GROUP_PATH_SUFFIX
  }

  private async getProjectRoleGroupPaths(project: ProjectWithDetails) {
    const [maintainer, devops, developer, reporter, security] = await Promise.all([
      this.getProjectMaintainerGroupPathSuffix(project),
      this.getProjectDevopsGroupPathSuffix(project),
      this.getProjectDeveloperGroupPathSuffix(project),
      this.getProjectReporterGroupPathSuffix(project),
      this.getProjectSecurityGroupPathSuffix(project),
    ])
    return {
      admin: generateProjectRoleGroupPaths(project, `${maintainer},${BASE_MAINTAINER_PROJECT_GROUP_PATH_SUFFIX}`),
      devops: generateProjectRoleGroupPaths(project, devops),
      developer: generateProjectRoleGroupPaths(project, developer),
      readonly: generateProjectRoleGroupPaths(project, reporter),
      security: generateProjectRoleGroupPaths(project, security),
    }
  }

  @StartActiveSpan()
  private async reconcileZones(zones: ZoneWithDetails[]) {
    const span = trace.getActiveSpan()
    span?.setAttribute('vault.zones.count', zones.length)
    this.logger.verbose(`Reconciling Vault zones (count=${zones.length})`)
    await Promise.all(zones.map(z => this.reconcileZone(z)))
  }

  @StartActiveSpan()
  private async reconcileZone(zone: ZoneWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.slug', zone.slug)
    this.logger.verbose(`Reconciling Vault zone ${zone.slug}`)
    await this.ensureZone(zone.slug)
  }

  private async ensureMount(kvName: string): Promise<void> {
    const createBody = {
      type: 'kv',
      config: {
        force_no_cache: true,
      },
      options: {
        version: 2,
      },
    }
    // `force_no_cache` is create-time-only in Vault: /tune silently ignores it
    // (verified against Vault v2.0.3), so existing mounts are not reconciled for it.
    const tuneBody = {
      options: {
        version: 2,
      },
    }
    try {
      const mounts = await this.client.listSysMounts()
      if (mounts[`${kvName}/`]) {
        await this.client.tuneSysMount(kvName, tuneBody)
        this.logger.log(`Vault mount ${kvName} already existed, so it was tuned to the expected settings`)
        return
      }
      await this.client.createSysMount(kvName, createBody)
      this.logger.log(`Created Vault mount ${kvName}`)
    } catch (error) {
      if (isVaultBadRequest(error)) {
        await this.client.tuneSysMount(kvName, tuneBody)
        this.logger.log(`Vault mount ${kvName} already existed, so it was tuned to the expected settings`)
        return
      }
      throw error
    }
  }

  private async deleteMount(kvName: string): Promise<void> {
    try {
      await this.client.deleteSysMounts(kvName)
      this.logger.log(`Deleted Vault mount ${kvName}`)
    } catch (error) {
      if (isVaultNotFound(error)) {
        this.logger.warn(`Vault mount ${kvName} was already missing`)
        return
      }
      throw error
    }
  }

  @StartActiveSpan()
  async ensureZone(zoneName: string): Promise<void> {
    const kvName = generateZoneName(zoneName)
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.name', zoneName)
    span?.setAttribute('vault.kv.name', kvName)
    const policyName = generateZoneTechReadOnlyPolicyName(zoneName)

    await this.ensureMount(kvName)
    await this.client.ensureSysPoliciesAcl(policyName, {
      policy: `path "${kvName}/*" { capabilities = ["read"] }`,
    })
    await this.client.ensureAuthApproleRole(kvName, generateApproleRoleBody([policyName]))
  }

  @StartActiveSpan()
  async deleteZone(zoneName: string): Promise<void> {
    const kvName = generateZoneName(zoneName)
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.name', zoneName)
    span?.setAttribute('vault.kv.name', kvName)
    const policyName = generateZoneTechReadOnlyPolicyName(zoneName)
    const roleName = kvName

    await this.deleteMount(kvName)

    const settled = await Promise.allSettled([
      this.client.deleteSysPoliciesAcl(policyName),
      this.client.deleteAuthApproleRole(roleName),
      this.client.delete(generateAppRoleSecretIdPath(this.baseConfig.projectsRootDir, roleName)),
    ])

    for (const result of settled) {
      if (result.status !== 'rejected') continue
      const error = result.reason
      if (isVaultNotFound(error)) continue
      throw error
    }
  }

  @StartActiveSpan()
  async ensureProject(project: ProjectWithDetails): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('vault.kv.name', project.slug)
    const appPolicyName = generateAppAdminPolicyName(project)
    const techPolicyName = generateTechReadOnlyPolicyName(project)
    const projectDevopsPolicyName = generateProjectPolicyName(project, 'devops')
    const projectDeveloperPolicyName = generateProjectPolicyName(project, 'developer')
    const projectReadOnlyPolicyName = generateProjectPolicyName(project, 'readonly')
    const projectSecurityPolicyName = generateProjectPolicyName(project, 'security')
    await this.ensureMount(project.slug)

    const [adminGroupPath, auditorGroupPath, securityGroupPath, projectRoleGroupPaths] = await Promise.all([
      this.getAdminGroupPath(project),
      this.getAuditorGroupPath(project),
      this.getSecurityGroupPath(project),
      this.getProjectRoleGroupPaths(project),
    ])

    const projectAdminGroups = generateProjectRoleGroups(project, 'admin', projectRoleGroupPaths.admin)
    const projectDevopsGroups = generateProjectRoleGroups(project, 'devops', projectRoleGroupPaths.devops)
    const projectDeveloperGroups = generateProjectRoleGroups(project, 'developer', projectRoleGroupPaths.developer)
    const projectReadOnlyGroups = generateProjectRoleGroups(project, 'readonly', projectRoleGroupPaths.readonly)
    const projectSecurityGroups = generateProjectRoleGroups(project, 'security', projectRoleGroupPaths.security)

    await Promise.all([
      this.ensureAppAdminPolicy(appPolicyName, project.slug),
      this.ensureTechReadOnlyPolicy(techPolicyName, project.slug),
      this.ensureProjectDevopsPolicy(projectDevopsPolicyName, project.slug),
      this.ensureProjectDeveloperPolicy(projectDeveloperPolicyName, project.slug),
      this.ensureProjectReadOnlyPolicy(projectReadOnlyPolicyName, project.slug),
      this.createProjectSecurityPolicy(projectSecurityPolicyName, project.slug),
      this.ensurePlatformAdminPolicy(PLATFORM_ADMIN_POLICY_NAME),
      this.ensurePlatformReadOnlyPolicy(PLATFORM_READONLY_POLICY_NAME),
      this.ensurePlatformSecurityPolicy(PLATFORM_SECURITY_POLICY_NAME),
      this.ensureIdentityGroup(CONSOLE_ADMIN_GROUP_NAME, [PLATFORM_ADMIN_POLICY_NAME], adminGroupPath),
      this.ensureIdentityGroup(CONSOLE_READONLY_GROUP_NAME, [PLATFORM_READONLY_POLICY_NAME], auditorGroupPath),
      this.ensureIdentityGroup(CONSOLE_SECURITY_GROUP_NAME, [PLATFORM_SECURITY_POLICY_NAME], securityGroupPath),
      ...projectAdminGroups.map(({ name, groupPath }) =>
        this.ensureIdentityGroup(name, [appPolicyName], groupPath)),
      ...projectDevopsGroups.map(({ name, groupPath }) =>
        this.ensureIdentityGroup(name, [projectDevopsPolicyName], groupPath)),
      ...projectDeveloperGroups.map(({ name, groupPath }) =>
        this.ensureIdentityGroup(name, [projectDeveloperPolicyName], groupPath)),
      ...projectReadOnlyGroups.map(({ name, groupPath }) =>
        this.ensureIdentityGroup(name, [projectReadOnlyPolicyName], groupPath)),
      ...projectSecurityGroups.map(({ name, groupPath }) =>
        this.ensureIdentityGroup(name, [projectSecurityPolicyName], groupPath)),
      this.client.ensureAuthApproleRole(project.slug, generateApproleRoleBody([techPolicyName, appPolicyName])),
      this.ensureGitlabMirrorSecrets(project),
    ])
  }

  /**
   * Reconciles the project's `<repo>-mirror` secrets with the declared repositories:
   * destroys every mirror secret whose repository is no longer declared.
   */
  private async ensureGitlabMirrorSecrets(project: ProjectWithDetails): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    const declaredRepoNames = project.repositories.map(repo => repo.internalRepoName)
    const declaredRepos = new Set(declaredRepoNames)
    const currentRepoNames = (await this.client.listKvMetadata(this.vaultConfig.kvName, generateProjectPath(this.baseConfig.projectsRootDir, project.slug)))
      .filter(secretPath => secretPath.endsWith('-mirror'))
      .map(secretPath => secretPath.slice(0, -'-mirror'.length))
    const orphanRepoNames = evictionSet(new Set(currentRepoNames), declaredRepos)
    span?.setAttribute('vault.orphan.mirror.count', orphanRepoNames.size)
    await Promise.all([...orphanRepoNames].map(async (repoName) => {
      await this.client.deleteGitlabMirrorCreds(project.slug, repoName)
      this.logger.log(`Deleted orphan Vault GitLab mirror credentials (projectSlug=${project.slug}, repoName=${repoName})`)
    }))
  }

  @StartActiveSpan()
  async deleteProject(project: ProjectWithDetails): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('vault.kv.name', project.slug)
    const appPolicyName = generateAppAdminPolicyName(project)
    const techPolicyName = generateTechReadOnlyPolicyName(project)
    const projectDevopsPolicyName = generateProjectPolicyName(project, 'devops')
    const projectDeveloperPolicyName = generateProjectPolicyName(project, 'developer')
    const projectReadOnlyPolicyName = generateProjectPolicyName(project, 'readonly')
    const projectSecurityPolicyName = generateProjectPolicyName(project, 'security')

    const projectRoleGroupPaths = await this.getProjectRoleGroupPaths(project)
    const projectRoleGroupNames = [
      ...generateProjectRoleGroups(project, 'admin', projectRoleGroupPaths.admin),
      ...generateProjectRoleGroups(project, 'devops', projectRoleGroupPaths.devops),
      ...generateProjectRoleGroups(project, 'developer', projectRoleGroupPaths.developer),
      ...generateProjectRoleGroups(project, 'readonly', projectRoleGroupPaths.readonly),
      ...generateProjectRoleGroups(project, 'security', projectRoleGroupPaths.security),
    ].map(({ name }) => name)

    await this.deleteMount(project.slug)

    const settled = await Promise.allSettled([
      this.client.deleteSysPoliciesAcl(appPolicyName),
      this.client.deleteSysPoliciesAcl(techPolicyName),
      this.client.deleteSysPoliciesAcl(projectDevopsPolicyName),
      this.client.deleteSysPoliciesAcl(projectDeveloperPolicyName),
      this.client.deleteSysPoliciesAcl(projectReadOnlyPolicyName),
      this.client.deleteSysPoliciesAcl(projectSecurityPolicyName),
      this.client.deleteAuthApproleRole(project.slug),
      ...projectRoleGroupNames.map(groupName => this.client.deleteIdentityGroupName(groupName)),
    ])
    for (const result of settled) {
      if (result.status !== 'rejected') continue
      const error = result.reason
      if (isVaultNotFound(error)) continue
      throw error
    }
  }

  @StartActiveSpan()
  private async ensureIdentityGroup(groupName: string, policies: string[], groupAliasName: string): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'vault.group.name': groupName,
      'vault.policies.count': policies.length,
    })
    await this.client.ensureIdentityGroupName(groupName, {
      name: groupName,
      type: 'external',
      policies,
    })

    const groupResult = await this.client.getIdentityGroupName(groupName)
    if (!groupResult.data?.id) {
      throw new VaultRequestError('InvalidResponse', `Vault group not found after upsert: ${groupName}`, { method: 'GET', path: `/v1/identity/group/name/${groupName}` })
    }

    const normalizedAliasName = groupAliasName.startsWith('/') ? groupAliasName : `/${groupAliasName}`
    if (groupResult.data.alias?.name === normalizedAliasName) return

    const methods = await this.client.getSysAuth()
    const oidc = methods['oidc/']
    if (!oidc?.accessor) {
      throw new VaultRequestError('InvalidResponse', 'Vault OIDC auth method not found (expected "oidc/")', { method: 'GET', path: '/v1/sys/auth' })
    }
    try {
      span?.setAttributes({
        'vault.group.alias.name': normalizedAliasName,
        'vault.oidc.accessor': oidc.accessor,
      })
      await this.client.createIdentityGroupAlias({
        name: normalizedAliasName,
        mount_accessor: oidc.accessor,
        canonical_id: groupResult.data.id,
      })
    } catch (error) {
      if (isVaultBadRequest(error)) return
      throw error
    }
  }

  async ensureAppAdminPolicy(name: string, projectSlug: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: `path "${projectSlug}/*" { capabilities = ["create", "read", "update", "delete", "list"] }`,
    })
  }

  async ensureProjectDevopsPolicy(name: string, projectSlug: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: [
        `path "${projectSlug}/data/*" { capabilities = ["create", "read", "update", "delete", "list"] }`,
        `path "${projectSlug}/metadata/*" { capabilities = ["read", "list"] }`,
        `path "${projectSlug}/delete/*" { capabilities = ["update"] }`,
        `path "${projectSlug}/undelete/*" { capabilities = ["update"] }`,
        `path "${projectSlug}/destroy/*" { capabilities = ["update"] }`,
      ].join('\n'),
    })
  }

  async ensureProjectDeveloperPolicy(name: string, projectSlug: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: [
        `path "${projectSlug}/data/*" { capabilities = ["create", "read", "update", "delete", "list"] }`,
        `path "${projectSlug}/metadata/*" { capabilities = ["read", "list"] }`,
      ].join('\n'),
    })
  }

  async ensureProjectReadOnlyPolicy(name: string, projectSlug: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: `path "${projectSlug}/data/*" { capabilities = ["list"] }`,
    })
  }

  async createProjectSecurityPolicy(name: string, projectSlug: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: [
        `path "${projectSlug}/metadata/*" { capabilities = ["list"] }`,
        `path "transit/keys/${projectSlug}/*" { capabilities = ["list"] }`,
      ].join('\n'),
    })
  }

  async ensurePlatformAdminPolicy(name: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: `path "sys/*" { capabilities = ["create", "read", "update", "delete", "list", "sudo"] }`,
    })
  }

  async ensurePlatformReadOnlyPolicy(name: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: [
        `path "sys/health" { capabilities = ["read"] }`,
        `path "sys/mounts" { capabilities = ["read"] }`,
        `path "sys/mounts/*" { capabilities = ["read"] }`,
        `path "sys/auth" { capabilities = ["read"] }`,
        `path "sys/auth/*" { capabilities = ["read"] }`,
        `path "sys/policies/*" { capabilities = ["read", "list"] }`,
      ].join('\n'),
    })
  }

  async ensurePlatformSecurityPolicy(name: string): Promise<void> {
    await this.client.ensureSysPoliciesAcl(name, {
      policy: [
        `path "sys/audit" { capabilities = ["read", "list"] }`,
        `path "sys/audit/*" { capabilities = ["read", "list"] }`,
        `path "sys/policies/*" { capabilities = ["read", "list"] }`,
        `path "sys/auth" { capabilities = ["read"] }`,
        `path "sys/auth/*" { capabilities = ["read"] }`,
      ].join('\n'),
    })
  }

  async ensureTechReadOnlyPolicy(name: string, projectSlug: string): Promise<void> {
    const robotSecretPath = generateProjectPath(this.baseConfig.projectsRootDir, `${projectSlug}/REGISTRY/ro-robot`)
    await this.client.ensureSysPoliciesAcl(name, {
      policy: `path "${this.vaultConfig.kvName}/data/${robotSecretPath}" { capabilities = ["read"] }`,
    })
  }

  async listProjectSecrets(projectSlug: string): Promise<string[]> {
    const projectPath = generateProjectPath(this.baseConfig.projectsRootDir, projectSlug)
    return this.listRecursive(this.vaultConfig.kvName, projectPath, '')
  }

  @StartActiveSpan()
  async deleteProjectSecrets(projectSlug: string): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'project.slug': projectSlug,
      'vault.kv.name': this.vaultConfig.kvName,
    })
    const secrets = await this.listProjectSecrets(projectSlug)
    span?.setAttribute('vault.secrets.count', secrets.length)

    const projectPath = generateProjectPath(this.baseConfig.projectsRootDir, projectSlug)
    await Promise.allSettled(secrets.map(async (relativePath) => {
      const fullPath = `${projectPath}/${relativePath}`
      try {
        await this.client.delete(fullPath)
      } catch (error) {
        if (isVaultNotFound(error)) return
        throw error
      }
    }))
  }

  private async listRecursive(
    kvName: string,
    basePath: string,
    relativePath: string,
  ): Promise<string[]> {
    const combined = relativePath.length === 0 ? basePath : `${basePath}/${relativePath}`
    const keys = await this.client.listKvMetadata(kvName, combined)
    if (keys.length === 0) return []

    const results: string[] = []
    for (const key of keys) {
      if (key.endsWith('/')) {
        const nestedRel = relativePath.length === 0 ? key.slice(0, -1) : `${relativePath}/${key.slice(0, -1)}`
        const nested = await this.listRecursive(kvName, basePath, nestedRel)
        results.push(...nested)
      } else {
        results.push(relativePath.length === 0 ? key : `${relativePath}/${key}`)
      }
    }
    return results
  }
}

function generateTechReadOnlyPolicyName(project: ProjectWithDetails) {
  return `tech--${project.slug}--ro`
}

function generateAppAdminPolicyName(project: ProjectWithDetails) {
  return `app--${project.slug}--admin`
}

function generateProjectPolicyName(project: ProjectWithDetails, scope: ProjectScope) {
  return `project--${project.slug}--${scope}`
}

function generateProjectGroupName(project: ProjectWithDetails, scope: ProjectScope) {
  return `project-${project.slug}-${scope}`
}

interface ProjectRoleGroup {
  name: string
  groupPath: string
}

// Un groupe d'identité Vault ne porte qu'un alias par auth mount : chaque
// chemin d'alias obtient son propre groupe (même policy). Chemin canonique ->
// nom historique ; chemin additionnel -> feuille du chemin (`/x/console/owner`
// -> `project-<slug>-owner`).
function generateProjectRoleGroups(
  project: ProjectWithDetails,
  scope: ProjectScope,
  groupPaths: Set<string>,
): ProjectRoleGroup[] {
  const canonicalPath = `/${project.slug}/console/${scope}`
  const paths = [...groupPaths]
  const primaryPath = groupPaths.has(canonicalPath) ? canonicalPath : paths[0]
  const primaryName = generateProjectGroupName(project, scope)
  return paths.map((groupPath) => {
    if (groupPath === primaryPath) return { name: primaryName, groupPath }
    const leaf = groupPath.split('/').findLast(Boolean)
    return { name: `project-${project.slug}-${leaf}`, groupPath }
  })
}

function generateProjectRoleGroupPaths(project: ProjectWithDetails, rawGroupPathSuffixes: string): Set<string> {
  return new Set(rawGroupPathSuffixes
    .split(',')
    .map(path => path.trim())
    .filter(Boolean)
    .map(path => `/${project.slug}${path}`))
}

function generateZoneName(name: string) {
  return `zone-${name}`
}

function generateZoneTechReadOnlyPolicyName(zoneName: string) {
  return `tech--${generateZoneName(zoneName)}--ro`
}

function generateApproleRoleBody(policies: string[]) {
  return {
    secret_id_num_uses: '0',
    secret_id_ttl: '0',
    token_max_ttl: '0',
    token_num_uses: '0',
    token_ttl: '0',
    token_type: 'batch',
    token_policies: policies,
  }
}
