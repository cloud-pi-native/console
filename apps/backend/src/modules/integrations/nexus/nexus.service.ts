import type { ConfigType } from '@nestjs/config'
import type { ProjectEventPayload } from '../../core/events/app-events.service'
import type { RequiredPluginResult } from '../../core/plugin/plugin.utils'
import type { NexusPrivilege } from './nexus-client.service'
import type { ProjectWithDetails } from './nexus-datastore.service'
import type {
  MavenHostedRepoKind,
} from './nexus.utils'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { trace } from '@opentelemetry/api'
import { baseConfigFactory } from '../../../config/base.config'
import { nexusConfigFactory } from '../../../config/nexus.config'
import { specificallyEnabled } from '../../core/plugin/plugin-config.utils'
import { capturePluginResult } from '../../core/plugin/plugin.utils'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { VaultClientService } from '../vault/vault-client.service'
import { isVaultNotFound } from '../vault/vault.utils'
import { NexusClientService } from './nexus-client.service'
import { NexusDatastoreService } from './nexus-datastore.service'
import {
  BASE_WRITE_PROJECT_GROUP_PATH_SUFFIX,
  DEFAULT_MAVEN_RELEASE_WRITE_POLICY,
  DEFAULT_MAVEN_SNAPSHOT_WRITE_POLICY,
  DEFAULT_NPM_WRITE_POLICY,
  DEFAULT_PLATFORM_READER_GROUP_PATHS,
  DEFAULT_PLATFORM_WRITE_GROUP_PATHS,
  DEFAULT_PROJECT_READER_GROUP_PATH_SUFFIXES,
  DEFAULT_PROJECT_WRITE_GROUP_PATH_SUFFIXES,
  NEXUS_CONFIG_KEY_ACTIVATE_MAVEN_REPO,
  NEXUS_CONFIG_KEY_ACTIVATE_NPM_REPO,
  NEXUS_CONFIG_KEY_MAVEN_RELEASE_WRITE_POLICY,
  NEXUS_CONFIG_KEY_MAVEN_SNAPSHOT_WRITE_POLICY,
  NEXUS_CONFIG_KEY_NPM_WRITE_POLICY,
  PLATFORM_READER_GROUP_PATHS_PLUGIN_KEY,
  PLATFORM_WRITE_GROUP_PATHS_PLUGIN_KEY,
  PLUGIN_NAME,
  PROJECT_READER_GROUP_PATH_SUFFIXES_PLUGIN_KEY,
  PROJECT_WRITE_GROUP_PATH_SUFFIXES_PLUGIN_KEY,
} from './nexus.constants'
import {
  generateMavenHostedRepoName,
  generateNexusCredPath,
  generateNpmHostedRepoName,
  generateRandomPassword,
  getPluginConfig,
} from './nexus.utils'

export interface EnsureMavenReposOptions {
  snapshotWritePolicy: string
  releaseWritePolicy: string
}

@Injectable()
export class NexusService {
  private readonly logger = new Logger(NexusService.name)

  constructor(
    @Inject(NexusDatastoreService) private readonly datastore: NexusDatastoreService,
    @Inject(NexusClientService) private readonly client: NexusClientService,
    @Inject(VaultClientService) private readonly vault: VaultClientService,
    @Inject(nexusConfigFactory.KEY) private readonly nexusConfig: ConfigType<typeof nexusConfigFactory>,
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
  ) {
    this.logger.log('NexusService initialized')
  }

  @OnEvent('project.upsert')
  async handleUpsert(payload: ProjectEventPayload): Promise<RequiredPluginResult<'nexus'>> {
    return capturePluginResult('nexus', async () => {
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
    this.logger.log(`Handling project upsert for ${project.slug}`)
    await this.ensureProject(project)
    const projects = await this.datastore.getAllProjects()
    await this.ensurePlatformRoles(projects)
  }

  @OnEvent('project.delete')
  async handleDelete(payload: ProjectEventPayload): Promise<RequiredPluginResult<'nexus'>> {
    return capturePluginResult('nexus', async () => {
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
    this.logger.log(`Handling project delete for ${project.slug}`)
    await this.deleteProject(project)
    const projects = await this.datastore.getAllProjects()
    await this.ensurePlatformRoles(projects)
  }

  // @Cron(CronExpression.EVERY_HOUR)
  @StartActiveSpan()
  async handleCron() {
    const span = trace.getActiveSpan()
    this.logger.log('Starting Nexus reconciliation')
    const projects = await this.datastore.getAllProjects()
    span?.setAttribute('nexus.projects.count', projects.length)
    await this.ensureProjects(projects)
    await this.ensurePlatformRoles(projects)
  }

  @StartActiveSpan()
  private async ensureProjects(projects: ProjectWithDetails[]) {
    const span = trace.getActiveSpan()
    span?.setAttribute('nexus.projects.count', projects.length)
    await Promise.all(projects.map(p => this.ensureProject(p)))
  }

  @StartActiveSpan()
  private async ensureProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)

    const enableMaven = specificallyEnabled(getPluginConfig(project, NEXUS_CONFIG_KEY_ACTIVATE_MAVEN_REPO)) ?? false
    const enableNpm = specificallyEnabled(getPluginConfig(project, NEXUS_CONFIG_KEY_ACTIVATE_NPM_REPO)) ?? false

    const mavenSnapshotWritePolicy = getPluginConfig(project, NEXUS_CONFIG_KEY_MAVEN_SNAPSHOT_WRITE_POLICY) ?? DEFAULT_MAVEN_SNAPSHOT_WRITE_POLICY
    const mavenReleaseWritePolicy = getPluginConfig(project, NEXUS_CONFIG_KEY_MAVEN_RELEASE_WRITE_POLICY) ?? DEFAULT_MAVEN_RELEASE_WRITE_POLICY
    const npmWritePolicy = getPluginConfig(project, NEXUS_CONFIG_KEY_NPM_WRITE_POLICY) ?? DEFAULT_NPM_WRITE_POLICY

    await Promise.all([
      enableMaven
        ? this.ensureMavenRepos(project, { snapshotWritePolicy: mavenSnapshotWritePolicy, releaseWritePolicy: mavenReleaseWritePolicy })
        : this.deleteMavenRepos(project),
      enableNpm
        ? this.ensureNpmRepos(project, npmWritePolicy)
        : this.deleteNpmRepos(project),
    ])

    const privileges = [
      ...(enableMaven
        ? [
            generateMavenGroupPrivilegeName(project),
            generateMavenHostedPrivilegeName(project, 'release'),
            generateMavenHostedPrivilegeName(project, 'snapshot'),
          ]
        : []),
      ...(enableNpm
        ? [
            generateNpmGroupPrivilegeName(project),
            generateNpmHostedPrivilegeName(project),
          ]
        : []),
    ]
    const readOnlyPrivileges = [
      ...(enableMaven
        ? [
            generateMavenGroupPrivilegeNameReadonly(project),
            generateMavenHostedPrivilegeNameReadonly(project, 'release'),
            generateMavenHostedPrivilegeNameReadonly(project, 'snapshot'),
          ]
        : []),
      ...(enableNpm
        ? [
            generateNpmGroupPrivilegeNameReadonly(project),
            generateNpmHostedPrivilegeNameReadonly(project),
          ]
        : []),
    ]
    await this.ensureRole(project, privileges)
    await this.ensureUser(project)
    await this.ensureProjectGroupRoles(project, { readOnlyPrivileges, writePrivileges: privileges })
  }

  private async ensurePrivilege(body: NexusPrivilege) {
    const existing = await this.client.getSecurityPrivileges(body.name)
    if (!existing) {
      await this.client.ensureSecurityPrivilegesRepositoryView(body)
      return
    }
    await this.client.updateSecurityPrivilegesRepositoryView(body.name, body)
  }

  private async ensureMavenHostedRepo(repoName: string, writePolicy: string) {
    const existing = await this.client.getRepositoriesMavenHosted(repoName)
    const body = {
      name: repoName,
      online: true,
      storage: {
        blobStoreName: 'default',
        strictContentTypeValidation: true,
        writePolicy,
      },
      component: { proprietaryComponents: true },
      maven: {
        versionPolicy: 'MIXED',
        layoutPolicy: 'STRICT',
        contentDisposition: 'ATTACHMENT',
      },
    }
    if (!existing) {
      await this.client.ensureRepositoriesMavenHosted(body)
      return
    }
    await this.client.updateRepositoriesMavenHosted(repoName, body)
  }

  private async ensureNpmHostedRepo(repoName: string, writePolicy: string) {
    const existing = await this.client.getRepositoriesNpmHosted(repoName)
    const body = {
      name: repoName,
      online: true,
      storage: {
        blobStoreName: 'default',
        strictContentTypeValidation: true,
        writePolicy,
      },
      component: { proprietaryComponents: true },
    }
    if (!existing) {
      await this.client.ensureRepositoriesNpmHosted(body)
      return
    }
    await this.client.updateRepositoriesNpmHosted(repoName, body)
  }

  private async ensureNpmGroupRepo(repoName: string, memberNames: string[]) {
    const existing = await this.client.getRepositoriesNpmGroup(repoName)
    const body = {
      name: repoName,
      online: true,
      storage: {
        blobStoreName: 'default',
        strictContentTypeValidation: true,
      },
      group: {
        memberNames,
      },
    }
    if (!existing) {
      await this.client.ensureRepositoriesNpmGroup(body)
      return
    }
    await this.client.updateRepositoriesNpmGroup(repoName, body)
  }

  private async ensureMavenHostedRepos(args: {
    releaseRepoName: string
    snapshotRepoName: string
    releaseWritePolicy: string
    snapshotWritePolicy: string
  }) {
    await Promise.all([
      this.ensureMavenHostedRepo(args.snapshotRepoName, args.snapshotWritePolicy),
      this.ensureMavenHostedRepo(args.releaseRepoName, args.releaseWritePolicy),
    ])
  }

  private async ensureMavenRepos(project: ProjectWithDetails, options: EnsureMavenReposOptions) {
    const releaseRepoName = generateMavenHostedRepoName(project, 'release')
    const snapshotRepoName = generateMavenHostedRepoName(project, 'snapshot')
    const groupRepoName = generateMavenGroupRepoName(project)

    const releasePrivilege = generateMavenHostedPrivilegeName(project, 'release')
    const snapshotPrivilege = generateMavenHostedPrivilegeName(project, 'snapshot')
    const groupPrivilege = generateMavenGroupPrivilegeName(project)
    const releasePrivilegeReadonly = generateMavenHostedPrivilegeNameReadonly(project, 'release')
    const snapshotPrivilegeReadonly = generateMavenHostedPrivilegeNameReadonly(project, 'snapshot')
    const groupPrivilegeReadonly = generateMavenGroupPrivilegeNameReadonly(project)

    await this.ensureMavenHostedRepos({
      releaseRepoName,
      snapshotRepoName,
      releaseWritePolicy: options.releaseWritePolicy,
      snapshotWritePolicy: options.snapshotWritePolicy,
    })

    await this.ensureMavenGroupRepo(
      groupRepoName,
      [releaseRepoName, snapshotRepoName, 'maven-public'],
    )

    const privilegesToEnsureWrite = [
      { repo: releaseRepoName, privilege: releasePrivilege },
      { repo: snapshotRepoName, privilege: snapshotPrivilege },
      { repo: groupRepoName, privilege: groupPrivilege },
    ]
    const privilegesToEnsureReadonly = [
      { repo: releaseRepoName, privilege: releasePrivilegeReadonly },
      { repo: snapshotRepoName, privilege: snapshotPrivilegeReadonly },
      { repo: groupRepoName, privilege: groupPrivilegeReadonly },
    ]
    await Promise.all([
      this.ensureRepositoryViewPrivileges({
        project,
        type: 'maven',
        format: 'maven2',
        entries: privilegesToEnsureWrite,
        actions: ['all'],
      }),
      this.ensureRepositoryViewPrivileges({
        project,
        type: 'maven',
        format: 'maven2',
        entries: privilegesToEnsureReadonly,
        actions: ['read', 'browse'],
      }),
    ])
  }

  private async ensureMavenGroupRepo(repoName: string, memberNames: string[]) {
    const existing = await this.client.getRepositoriesMavenGroup(repoName)
    const body = {
      name: repoName,
      online: true,
      storage: {
        blobStoreName: 'default',
        strictContentTypeValidation: true,
      },
      group: {
        memberNames,
      },
    }
    if (!existing) {
      await this.client.ensureRepositoriesMavenGroup(body)
      return
    }
    await this.client.updateRepositoriesMavenGroup(repoName, body)
  }

  private async ensureRepositoryViewPrivileges(args: {
    project: ProjectWithDetails
    type: string
    format: string
    entries: Array<{ repo: string, privilege: string }>
    actions: string[]
  }) {
    for (const entry of args.entries) {
      await this.ensurePrivilege({
        type: args.type,
        name: entry.privilege,
        description: `Privilege for organization ${args.project.slug} for repo ${entry.repo}`,
        actions: args.actions,
        format: args.format,
        repository: entry.repo,
      })
    }
  }

  private async deleteMavenRepos(project: ProjectWithDetails) {
    const hostedRepoNames = [
      generateMavenHostedRepoName(project, 'release'),
      generateMavenHostedRepoName(project, 'snapshot'),
    ]
    const privileges = [
      generateMavenGroupPrivilegeName(project),
      generateMavenHostedPrivilegeName(project, 'release'),
      generateMavenHostedPrivilegeName(project, 'snapshot'),
      generateMavenGroupPrivilegeNameReadonly(project),
      generateMavenHostedPrivilegeNameReadonly(project, 'release'),
      generateMavenHostedPrivilegeNameReadonly(project, 'snapshot'),
    ]
    await Promise.all(privileges.map(privilege => this.client.deleteSecurityPrivileges(privilege)))
    // Nexus responds 500 when deleting a hosted repo still referenced by a group, so delete the group first
    await this.client.deleteRepositoriesByName(generateMavenGroupRepoName(project))
    await Promise.all(hostedRepoNames.map(repo => this.client.deleteRepositoriesByName(repo)))
  }

  private async ensureNpmRepos(project: ProjectWithDetails, writePolicy: string) {
    const hostedRepoName = generateNpmHostedRepoName(project)
    const groupRepoName = generateNpmGroupRepoName(project)

    const hostedPrivilege = generateNpmHostedPrivilegeName(project)
    const groupPrivilege = generateNpmGroupPrivilegeName(project)
    const hostedPrivilegeReadonly = generateNpmHostedPrivilegeNameReadonly(project)
    const groupPrivilegeReadonly = generateNpmGroupPrivilegeNameReadonly(project)

    await this.ensureNpmHostedRepo(hostedRepoName, writePolicy)
    await this.ensureNpmGroupRepo(groupRepoName, [hostedRepoName])

    const privilegesToEnsureWrite = [
      { repo: hostedRepoName, privilege: hostedPrivilege },
      { repo: groupRepoName, privilege: groupPrivilege },
    ]
    const privilegesToEnsureReadonly = [
      { repo: hostedRepoName, privilege: hostedPrivilegeReadonly },
      { repo: groupRepoName, privilege: groupPrivilegeReadonly },
    ]
    await Promise.all([
      this.ensureRepositoryViewPrivileges({
        project,
        type: 'npm',
        format: 'npm',
        entries: privilegesToEnsureWrite,
        actions: ['all'],
      }),
      this.ensureRepositoryViewPrivileges({
        project,
        type: 'npm',
        format: 'npm',
        entries: privilegesToEnsureReadonly,
        actions: ['read', 'browse'],
      }),
    ])
  }

  private async deleteNpmRepos(project: ProjectWithDetails) {
    const privileges = [
      generateNpmGroupPrivilegeName(project),
      generateNpmHostedPrivilegeName(project),
      generateNpmGroupPrivilegeNameReadonly(project),
      generateNpmHostedPrivilegeNameReadonly(project),
    ]
    await Promise.all(privileges.map(privilege => this.client.deleteSecurityPrivileges(privilege)))
    // Nexus responds 500 when deleting a hosted repo still referenced by a group, so delete the group first
    await this.client.deleteRepositoriesByName(generateNpmGroupRepoName(project))
    await this.client.deleteRepositoriesByName(generateNpmHostedRepoName(project))
  }

  private async ensureRole(project: ProjectWithDetails, privileges: string[]) {
    const roleId = `${project.slug}-ID`
    const role = await this.client.getSecurityRoles(roleId)
    if (!role) {
      await this.client.ensureSecurityRoles({
        id: roleId,
        name: `${project.slug}-role`,
        description: 'desc',
        privileges,
      })
      return
    }
    await this.client.updateSecurityRoles(roleId, {
      id: roleId,
      name: `${project.slug}-role`,
      privileges,
    })
  }

  private async ensureUser(project: ProjectWithDetails) {
    const vaultPath = generateNexusCredPath(this.baseConfig.projectsRootDir, project.slug)
    let existingPassword: string | undefined
    try {
      existingPassword = await this.vault.read(vaultPath).then(res => res.data?.NEXUS_PASSWORD)
    } catch (error) {
      if (isVaultNotFound(error)) {
        existingPassword = undefined
      } else {
        throw error
      }
    }

    const ensuredPassword = existingPassword ?? generateRandomPassword(30)
    const users = await this.client.getSecurityUsers(project.slug)
    const existing = users.find(u => u.userId === project.slug)
    if (existing) {
      if (!existingPassword || existingPassword !== ensuredPassword) {
        await this.client.updateSecurityUsersChangePassword(project.slug, ensuredPassword)
      }
    } else {
      await this.client.ensureSecurityUsers({
        userId: project.slug,
        firstName: project.owner.firstName,
        lastName: project.owner.lastName,
        emailAddress: project.owner.email,
        password: ensuredPassword,
        status: 'active',
        roles: [`${project.slug}-ID`],
      })
    }

    await this.vault.write({
      NEXUS_PASSWORD: ensuredPassword,
      NEXUS_USERNAME: project.slug,
    }, vaultPath)
  }

  private async ensureSecurityRole(id: string, privileges: string[]) {
    const role = await this.client.getSecurityRoles(id)
    if (!role) {
      await this.client.ensureSecurityRoles({
        id,
        name: id,
        description: 'desc',
        privileges,
      })
      return
    }
    await this.client.updateSecurityRoles(id, {
      id,
      name: id,
      privileges,
    })
  }

  private async getOptionalConfigValue(project: ProjectWithDetails, key: string) {
    const projectValue = getPluginConfig(project, key)
    if (projectValue) return projectValue
    return await this.datastore.getAdminPluginConfig(PLUGIN_NAME, key)
  }

  private async ensureProjectGroupRoles(project: ProjectWithDetails, args: { readOnlyPrivileges: string[], writePrivileges: string[] }) {
    const rawWriteSuffixes = await this.getOptionalConfigValue(project, PROJECT_WRITE_GROUP_PATH_SUFFIXES_PLUGIN_KEY)
      ?? DEFAULT_PROJECT_WRITE_GROUP_PATH_SUFFIXES

    const rawReadSuffixes = await this.getOptionalConfigValue(project, PROJECT_READER_GROUP_PATH_SUFFIXES_PLUGIN_KEY)
      ?? DEFAULT_PROJECT_READER_GROUP_PATH_SUFFIXES

    const writeGroupPaths = generateProjectRoleGroupPath(project, `${rawWriteSuffixes || DEFAULT_PROJECT_WRITE_GROUP_PATH_SUFFIXES},${BASE_WRITE_PROJECT_GROUP_PATH_SUFFIX}`)
    const readGroupPaths = generateProjectRoleGroupPath(project, rawReadSuffixes || DEFAULT_PROJECT_READER_GROUP_PATH_SUFFIXES)

    const byId = generateRolePrivilegesMapping({
      readGroupPaths,
      writeGroupPaths,
      readOnlyPrivileges: args.readOnlyPrivileges,
      writePrivileges: args.writePrivileges,
    })

    await Promise.all(Array.from(byId.entries(), ([id, privileges]) => this.ensureSecurityRole(id, privileges)))
  }

  private async ensurePlatformRoles(projects: ProjectWithDetails[]) {
    const rawWriteGroupPaths = await this.datastore.getAdminPluginConfig(PLUGIN_NAME, PLATFORM_WRITE_GROUP_PATHS_PLUGIN_KEY)
      ?? DEFAULT_PLATFORM_WRITE_GROUP_PATHS

    const rawReadGroupPaths = await this.datastore.getAdminPluginConfig(PLUGIN_NAME, PLATFORM_READER_GROUP_PATHS_PLUGIN_KEY)
      ?? DEFAULT_PLATFORM_READER_GROUP_PATHS

    const readonlyPrivileges = new Set<string>()
    const writePrivileges = new Set<string>()
    for (const project of projects) {
      const computed = computeProjectPrivileges(project)
      for (const privilege of computed.readOnly) readonlyPrivileges.add(privilege)
      for (const privilege of computed.write) writePrivileges.add(privilege)
    }

    const byId = generateRolePrivilegesMapping({
      readGroupPaths: parseOidcGroupPaths(rawReadGroupPaths || DEFAULT_PLATFORM_READER_GROUP_PATHS),
      writeGroupPaths: parseOidcGroupPaths(rawWriteGroupPaths || DEFAULT_PLATFORM_WRITE_GROUP_PATHS),
      readOnlyPrivileges: [...readonlyPrivileges],
      writePrivileges: [...writePrivileges],
    })

    // Platform roles aggregate privileges of every Nexus-enabled project; a stale
    // project (e.g. privileges missing on this instance) must not block the current one.
    const entries = Array.from(byId.entries())
    const results = await Promise.allSettled(entries.map(([id, privileges]) => this.ensureSecurityRole(id, privileges)))
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.warn(`Failed to ensure platform role ${entries[index][0]}: ${result.reason instanceof Error ? result.reason.message : result.reason}`)
      }
    })
  }

  private async deleteProjectGroupRoles(project: ProjectWithDetails) {
    const rawWriteSuffixes = await this.getOptionalConfigValue(project, PROJECT_WRITE_GROUP_PATH_SUFFIXES_PLUGIN_KEY)
      ?? DEFAULT_PROJECT_WRITE_GROUP_PATH_SUFFIXES

    const rawReadSuffixes = await this.getOptionalConfigValue(project, PROJECT_READER_GROUP_PATH_SUFFIXES_PLUGIN_KEY)
      ?? DEFAULT_PROJECT_READER_GROUP_PATH_SUFFIXES

    const groupPaths = new Set([
      ...generateProjectRoleGroupPath(project, rawWriteSuffixes || DEFAULT_PROJECT_WRITE_GROUP_PATH_SUFFIXES),
      ...generateProjectRoleGroupPath(project, rawReadSuffixes || DEFAULT_PROJECT_READER_GROUP_PATH_SUFFIXES),
      ...generateProjectRoleGroupPath(project, BASE_WRITE_PROJECT_GROUP_PATH_SUFFIX),
    ])

    const ids = [...new Set([...groupPaths].map(generateRoleId))]
    await Promise.all(ids.map(id => this.client.deleteSecurityRoles(id)))
  }

  @StartActiveSpan()
  private async deleteProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    await Promise.all([
      this.deleteMavenRepos(project),
      this.deleteNpmRepos(project),
    ])

    await Promise.all([
      this.deleteProjectGroupRoles(project),
      this.client.deleteSecurityRoles(`${project.slug}-ID`),
      this.client.deleteSecurityUsers(project.slug),
    ])

    const vaultPath = generateNexusCredPath(this.baseConfig.projectsRootDir, project.slug)
    try {
      await this.vault.delete(vaultPath)
    } catch (error) {
      if (isVaultNotFound(error)) return
      throw error
    }
  }
}

function generateMavenHostedPrivilegeName(project: ProjectWithDetails, kind: MavenHostedRepoKind) {
  return `${project.slug}-privilege-${kind}`
}

function generateMavenGroupRepoName(project: ProjectWithDetails) {
  return `${project.slug}-repository-group`
}

function generateMavenGroupPrivilegeName(project: ProjectWithDetails) {
  return `${project.slug}-privilege-group`
}

function generateNpmHostedPrivilegeName(project: ProjectWithDetails) {
  return `${project.slug}-npm-privilege`
}

function generateNpmGroupRepoName(project: ProjectWithDetails) {
  return `${project.slug}-npm-group`
}

function generateNpmGroupPrivilegeName(project: ProjectWithDetails) {
  return `${project.slug}-npm-group-privilege`
}

function generateMavenHostedPrivilegeNameReadonly(project: ProjectWithDetails, kind: MavenHostedRepoKind) {
  return `${generateMavenHostedPrivilegeName(project, kind)}-ro`
}

function generateMavenGroupPrivilegeNameReadonly(project: ProjectWithDetails) {
  return `${generateMavenGroupPrivilegeName(project)}-ro`
}

function generateNpmHostedPrivilegeNameReadonly(project: ProjectWithDetails) {
  return `${generateNpmHostedPrivilegeName(project)}-ro`
}

function generateNpmGroupPrivilegeNameReadonly(project: ProjectWithDetails) {
  return `${generateNpmGroupPrivilegeName(project)}-ro`
}

function generateProjectRoleGroupPath(project: ProjectWithDetails, rawGroupPathSuffixes: string): Set<string> {
  return new Set(rawGroupPathSuffixes
    .split(',')
    .map(path => path.trim())
    .filter(Boolean)
    .map(path => `/${project.slug}${path}`))
}

function parseOidcGroupPaths(rawGroupPaths: string) {
  return rawGroupPaths
    .split(',')
    .map(path => path.trim())
    .filter(Boolean)
}

function generateRolePrivilegesMapping(args: { readGroupPaths: Iterable<string>, writeGroupPaths: Iterable<string>, readOnlyPrivileges: string[], writePrivileges: string[] }) {
  const byId = new Map<string, string[]>()
  for (const groupPath of args.readGroupPaths) byId.set(generateRoleId(groupPath), args.readOnlyPrivileges)
  for (const groupPath of args.writeGroupPaths) byId.set(generateRoleId(groupPath), args.writePrivileges)
  return byId
}

function generateRoleId(groupPath: string) {
  const trimmed = groupPath.trim()
  const withoutLeadingSlash = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed
  return withoutLeadingSlash.replaceAll('/', '-')
}

function computeProjectPrivileges(project: ProjectWithDetails) {
  const enableMaven = specificallyEnabled(getPluginConfig(project, NEXUS_CONFIG_KEY_ACTIVATE_MAVEN_REPO)) ?? false
  const enableNpm = specificallyEnabled(getPluginConfig(project, NEXUS_CONFIG_KEY_ACTIVATE_NPM_REPO)) ?? false

  const write = [
    ...(enableMaven
      ? [
          generateMavenGroupPrivilegeName(project),
          generateMavenHostedPrivilegeName(project, 'release'),
          generateMavenHostedPrivilegeName(project, 'snapshot'),
        ]
      : []),
    ...(enableNpm
      ? [
          generateNpmGroupPrivilegeName(project),
          generateNpmHostedPrivilegeName(project),
        ]
      : []),
  ]

  const readOnly = [
    ...(enableMaven
      ? [
          generateMavenGroupPrivilegeNameReadonly(project),
          generateMavenHostedPrivilegeNameReadonly(project, 'release'),
          generateMavenHostedPrivilegeNameReadonly(project, 'snapshot'),
        ]
      : []),
    ...(enableNpm
      ? [
          generateNpmGroupPrivilegeNameReadonly(project),
          generateNpmHostedPrivilegeNameReadonly(project),
        ]
      : []),
  ]

  return { readOnly, write }
}
