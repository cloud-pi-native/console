import type { MemberSchema } from '@gitbeaker/core'
import type { ConfigType } from '@nestjs/config'
import type { AdminRoleEventPayload, ProjectEventPayload, ProjectMemberEventPayload, RepositorySyncEventPayload, ZoneEventPayload } from '../../core/events/app-events.service'
import type { RequiredPluginResult } from '../../core/plugin/plugin.utils'
import type { MirrorUserSecret, VaultSecret } from '../vault/vault-client.service'
import type { GroupSchemaWith } from './gitlab-client.service'
import type { ProjectWithDetails } from './gitlab-datastore.service'
import { daysAgo } from '@cpn-console/shared'
import { AccessLevel } from '@gitbeaker/core'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { trace } from '@opentelemetry/api'
import { gitlabConfigFactory } from '../../../config/gitlab.config'
import { getAll } from '../../../utils/iterable.utils'
import { specificallyEnabled } from '../../core/plugin/plugin-config.utils'
import { capturePluginResult } from '../../core/plugin/plugin.utils'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { VaultClientService } from '../vault/vault-client.service'
import { GitlabClientService } from './gitlab-client.service'
import { GitlabDatastoreService } from './gitlab-datastore.service'
import { GitlabMirrorConfigError, GitlabProjectNotFoundError, GitlabUserNotFoundError } from './gitlab-error'
import {
  ADMIN_GROUP_PATH_PLUGIN_KEY,
  AUDITOR_GROUP_PATH_PLUGIN_KEY,
  BASE_MAINTAINER_PROJECT_GROUP_PATH_SUFFIX,
  DEFAULT_ADMIN_GROUP_PATH,
  DEFAULT_AUDITOR_GROUP_PATH,
  DEFAULT_PROJECT_DEVELOPER_GROUP_PATH_SUFFIX,
  DEFAULT_PROJECT_MAINTAINER_GROUP_PATH_SUFFIX,
  DEFAULT_PROJECT_REPORTER_GROUP_PATH_SUFFIX,
  GITLAB_CI_CONFIG_PATH,
  INFRA_APPS_REPO_NAME,
  PLUGIN_NAME,
  PROJECT_DEVELOPER_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PROJECT_MAINTAINER_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PROJECT_REPORTER_GROUP_PATH_SUFFIX_PLUGIN_KEY,
  PURGE_PLUGIN_KEY,
} from './gitlab.constants'
import {
  adminRoleFlag,
  generateAccessLevelMapping,
  generateAdminRoleMapping,
  generateName,
  generateProjectRoleGroupPath,
  generateUsername,
  generateUsernameCandidates,
  getProjectPluginConfig,
  hasGitbeakerCause,
  isDeclaredRepo,
  isOwnedRepo,
  isOwnedUser,
  isSystemRepo,
  parseGroupPaths,
} from './gitlab.utils'

type ProjectAccessLevel = Exclude<AccessLevel, (typeof AccessLevel)['ADMIN']>

@Injectable()
export class GitlabService {
  private readonly logger = new Logger(GitlabService.name)

  constructor(
    @Inject(GitlabDatastoreService) private readonly datastore: GitlabDatastoreService,
    @Inject(GitlabClientService) private readonly gitlab: GitlabClientService,
    @Inject(VaultClientService) private readonly vault: VaultClientService,
    @Inject(gitlabConfigFactory.KEY) private readonly gitlabConfig: ConfigType<typeof gitlabConfigFactory>,
  ) {
    this.logger.log('GitLabService initialized')
  }

  @OnEvent('project.upsert')
  @OnEvent('projectRole.upsert')
  @OnEvent('projectRole.delete')
  @OnEvent('repository.upsert')
  @OnEvent('repository.delete')
  async handleUpsert(payload: ProjectEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', async () => {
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
    await this.ensureProjectGroup(project)
    this.logger.log(`GitLab sync completed for project ${project.slug}`)
  }

  @OnEvent('project.delete')
  async handleDelete(payload: ProjectEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', async () => {
      const project = await this.datastore.getProject(payload.projectId)
      if (!project) {
        this.logger.warn(`project event skipped: project not found (projectId=${payload.projectId})`)
        return
      }
      return this.cleanupProject(project)
    })
  }

  @OnEvent('adminRole.upsert')
  async handleAdminRoleUpsert(role: AdminRoleEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.syncAdminRole(role))
  }

  @OnEvent('adminRole.delete')
  async handleAdminRoleDelete(role: AdminRoleEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.syncAdminRole(role, false))
  }

  @StartActiveSpan()
  private async syncAdminRole(role: AdminRoleEventPayload, enabled = true) {
    const span = trace.getActiveSpan()
    span?.setAttribute('admin_role.id', role.id)
    this.logger.log(`Handling an admin role ${enabled ? 'upsert' : 'delete'} event for ${role.id}`)

    const roleData = await this.datastore.getAdminRoleWithMembers(role.id)
    if (!roleData) {
      this.logger.warn(`adminRole event skipped: role not found (roleId=${role.id})`)
      return
    }

    const { isAdminRole, isAuditorRole } = await this.getAdminRoleFlags(roleData.oidcGroup)
    if (!isAdminRole && !isAuditorRole) {
      this.logger.verbose(`Not a managed role for GitLab plugin (roleId=${role.id})`)
      return
    }

    for (const member of roleData.members) {
      await this.gitlab.ensureUser({
        email: member.email,
        username: generateUsername(member.email),
        name: generateName(member.firstName, member.lastName),
        admin: isAdminRole ? enabled : undefined,
        auditor: isAuditorRole ? enabled : undefined,
      }, {
        cpnUserId: member.id,
      })
    }
  }

  private async getAdminRoleFlags(oidcGroup: string | null) {
    const group = oidcGroup ?? ''
    return {
      isAdminRole: parseGroupPaths(await this.getAdminGroupPath()).includes(group),
      isAuditorRole: parseGroupPaths(await this.getAuditorGroupPath()).includes(group),
    }
  }

  @OnEvent('repository.sync')
  async handleRepositorySync(payload: RepositorySyncEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.syncRepositoryMirror(payload))
  }

  @OnEvent('zone.upsert')
  async handleUpsertZone(payload: ZoneEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.syncZone(payload))
  }

  @StartActiveSpan()
  private async syncZone(payload: ZoneEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.id', payload.id)
    const slug = await this.datastore.getZoneSlug(payload.id)
    if (!slug) {
      this.logger.warn(`zone.upsert skipped: zone not found (zoneId=${payload.id})`)
      return
    }
    this.logger.log(`Handling a zone upsert event for ${slug}`)
    await this.gitlab.ensureInfraGroupRepo(slug)
    this.logger.log(`GitLab zone sync completed for ${slug}`)
  }

  @OnEvent('zone.delete')
  async handleDeleteZone(payload: ZoneEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.cleanupZone(payload))
  }

  @StartActiveSpan()
  private async cleanupZone(payload: ZoneEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('zone.id', payload.id)
    const slug = await this.datastore.getZoneSlug(payload.id)
    if (!slug) {
      this.logger.warn(`zone.delete skipped: zone not found (zoneId=${payload.id})`)
      return
    }
    this.logger.log(`Handling a zone delete event for ${slug}`)
    await this.gitlab.deleteInfraGroupRepo(slug)
    this.logger.log(`GitLab zone cleanup completed for ${slug}`)
  }

  @OnEvent('projectMember.upsert')
  async handleProjectMemberUpsert(payload: ProjectMemberEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.syncProjectMembers(payload))
  }

  @OnEvent('projectMember.delete')
  async handleProjectMemberDelete(payload: ProjectMemberEventPayload): Promise<RequiredPluginResult<'gitlab'>> {
    return capturePluginResult('gitlab', () => this.removeProjectMember(payload))
  }

  @StartActiveSpan()
  private async syncRepositoryMirror(payload: RepositorySyncEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('repository.id', payload.repositoryId)
    const repository = await this.datastore.getRepositoryWithProjectSlug(payload.repositoryId)
    if (!repository) {
      this.logger.warn(`repository.sync skipped: repository not found (repositoryId=${payload.repositoryId})`)
      return
    }
    span?.setAttribute('project.slug', repository.projectSlug)
    span?.setAttribute('repository.name', repository.internalRepoName)
    this.logger.log(`Handling a repository sync event for ${repository.projectSlug}/${repository.internalRepoName}`)
    // A full sync has no branch to designate; the client turns that into an empty
    // GIT_BRANCH_DEPLOY, which is what the mirror pipeline expects.
    await this.gitlab.triggerMirror(
      repository.projectSlug,
      repository.internalRepoName,
      payload.syncAllBranches,
      payload.syncAllBranches ? undefined : payload.branchName,
    )
    this.logger.log(`GitLab mirror pipeline triggered for ${repository.projectSlug}/${repository.internalRepoName}`)
  }

  @StartActiveSpan()
  private async cleanupProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.log(`Handling a project delete event for ${project.slug}`)
    const projectGroupPath = `${this.gitlabConfig.projectRootDir}/${project.slug}`
    const group = await this.gitlab.getGroupByPath(projectGroupPath)
    if (group) {
      await this.gitlab.deleteGroup(group)
    }
    this.logger.log(`GitLab cleanup completed for project ${project.slug}`)
  }

  @StartActiveSpan()
  private async syncProjectMembers(payload: ProjectMemberEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.id', payload.projectId)
    span?.setAttribute('project.member.userId', payload.userId)
    this.logger.log(`Handling a project member upsert event (projectId=${payload.projectId}, userId=${payload.userId})`)
    const project = await this.datastore.getProject(payload.projectId)
    if (!project) {
      throw new GitlabProjectNotFoundError(`Project not found for member sync (projectId=${payload.projectId})`, 'syncProjectMembers')
    }
    const group = await this.gitlab.ensureProjectSubGroup(project.slug)
    const members = await this.gitlab.getGroupMembers(group)
    await this.ensureProjectGroupMembers(project, group, members)
    this.logger.log(`GitLab member sync completed (projectId=${payload.projectId}, slug=${project.slug})`)
  }

  @StartActiveSpan()
  private async removeProjectMember(payload: ProjectMemberEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.id', payload.projectId)
    span?.setAttribute('project.member.userId', payload.userId)
    this.logger.log(`Handling a project member delete event (projectId=${payload.projectId}, userId=${payload.userId})`)
    const user = await this.datastore.getUser(payload.userId)
    if (!user) {
      throw new GitlabUserNotFoundError(`User not found for member removal (userId=${payload.userId})`, 'removeProjectMember')
    }
    const project = await this.datastore.getProject(payload.projectId)
    if (!project) {
      throw new GitlabProjectNotFoundError(`Project not found for member removal (projectId=${payload.projectId})`, 'removeProjectMember')
    }
    const gitlabUser = await this.gitlab.getUserByEmail(user.email)
    if (!gitlabUser) {
      this.logger.log(`User absent from GitLab, nothing to remove (projectId=${payload.projectId}, userId=${payload.userId})`)
      return
    }
    const group = await this.gitlab.getProjectGroup(project.slug)
    if (!group) {
      this.logger.log(`No GitLab group for project, nothing to remove (projectId=${payload.projectId}, slug=${project.slug})`)
      return
    }
    await this.gitlab.removeGroupMember(group, gitlabUser.id)
    this.logger.log(`GitLab member removed (projectId=${payload.projectId}, gitlabUserId=${gitlabUser.id})`)
  }

  // @Cron(CronExpression.EVERY_HOUR)
  @StartActiveSpan()
  async handleCron() {
    const span = trace.getActiveSpan()
    span?.setAttribute('gitlab.projects.count', 0)
    this.logger.log('Starting GitLab reconciliation')
    const projects = await this.datastore.getAllProjects()
    span?.setAttribute('gitlab.projects.count', projects.length)
    this.logger.log(`Loaded ${projects.length} projects for GitLab reconciliation`)
    await this.ensureProjectGroups(projects)
    this.logger.log(`GitLab reconciliation completed (${projects.length})`)
  }

  @StartActiveSpan()
  private async ensureProjectGroups(projects: ProjectWithDetails[]) {
    const span = trace.getActiveSpan()
    span?.setAttribute('gitlab.projects.count', projects.length)
    this.logger.verbose(`Reconciling GitLab project groups (${projects.length})`)
    await Promise.all(projects.map(p => this.ensureProjectGroup(p)))
  }

  @StartActiveSpan()
  private async ensureProjectGroup(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.verbose(`Reconciling GitLab project group (${project.slug})`)
    const group = await this.gitlab.ensureProjectSubGroup(project.slug)
    const members = await this.gitlab.getGroupMembers(group)
    this.logger.verbose(`Loaded GitLab project group state (${project.slug}): groupId=${group.id} members=${members.length}`)
    await this.ensureProjectGroupMembers(project, group, members)
    await this.ensureSystemRepos(project)
    await this.ensureProjectRepos(project, group)
    await this.purgeOrphanRepos(project, group)
    this.logger.verbose(`GitLab project group reconciled (${project.slug})`)
  }

  @StartActiveSpan()
  private async ensureProjectGroupMembers(
    project: ProjectWithDetails,
    group: GroupSchemaWith<'id'>,
    members: MemberSchema[],
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.verbose(`Reconciling GitLab group members for project ${project.slug} (groupId=${group.id}, members=${members.length})`)
    const { adminRoleIds, auditorRoleIds } = await this.getAdminRoleIds(project)
    await this.addMissingMembers(project, group, members, adminRoleIds, auditorRoleIds)
    await this.addMissingOwnerMember(project, group, members, adminRoleIds, auditorRoleIds)
    await this.purgeOrphanMembers(project, group, members)
  }

  private async addMissingMembers(
    project: ProjectWithDetails,
    group: GroupSchemaWith<'id'>,
    members: MemberSchema[],
    adminRoleIds: string[],
    auditorRoleIds: string[],
  ) {
    const membersById = new Map(members.map(m => [m.id, m]))
    const groupPaths = await this.getProjectRoleGroupPaths(project)
    const accessLevelByUserId = generateAccessLevelMapping(project, groupPaths)

    await Promise.all(project.members.map(async ({ user }) => {
      if (user.id === project.owner.id) return
      const admin = adminRoleFlag(user, adminRoleIds) || undefined
      const auditor = adminRoleFlag(user, auditorRoleIds) || undefined
      const gitlabUser = await this.gitlab.ensureUser({
        email: user.email,
        username: generateUsername(user.email),
        name: generateName(user.firstName, user.lastName),
        admin,
        auditor,
      }, {
        cpnUserId: user.id,
      })
      if (!gitlabUser) {
        this.logger.warn(`Unable to resolve a GitLab user for a project member (project=${project.slug}, userId=${user.id}, email=${user.email})`)
        return
      }
      const accessLevel = accessLevelByUserId.get(user.id) ?? AccessLevel.GUEST
      await this.ensureGroupMemberAccessLevel(group, gitlabUser.id, accessLevel, membersById)
    }))
  }

  private async ensureGroupMemberAccessLevel(
    group: GroupSchemaWith<'id'>,
    gitlabUserId: number,
    accessLevel: ProjectAccessLevel,
    membersById: Map<number, MemberSchema>,
  ) {
    const existingMember = membersById.get(gitlabUserId)

    if (accessLevel === AccessLevel.NO_ACCESS) {
      if (existingMember) {
        await this.gitlab.removeGroupMember(group, gitlabUserId)
      }
      return
    }

    if (!existingMember) {
      await this.gitlab.addGroupMember(group, gitlabUserId, accessLevel)
      return
    }

    if (existingMember.access_level !== accessLevel) {
      await this.gitlab.editGroupMember(group, gitlabUserId, accessLevel)
    }
  }

  private async addMissingOwnerMember(
    project: ProjectWithDetails,
    group: GroupSchemaWith<'id'>,
    members: MemberSchema[],
    adminRoleIds: string[],
    auditorRoleIds: string[],
  ) {
    const admin = adminRoleFlag(project.owner, adminRoleIds) || undefined
    const auditor = adminRoleFlag(project.owner, auditorRoleIds) || undefined
    const gitlabUser = await this.gitlab.ensureUser({
      email: project.owner.email,
      username: generateUsername(project.owner.email),
      name: generateName(project.owner.firstName, project.owner.lastName),
      admin,
      auditor,
    }, {
      cpnUserId: project.owner.id,
    })
    if (!gitlabUser) {
      this.logger.warn(`Unable to resolve the GitLab owner account (project=${project.slug}, ownerId=${project.owner.id}, email=${project.owner.email})`)
      return
    }
    const membersById = new Map(members.map(m => [m.id, m]))
    await this.ensureGroupMemberAccessLevel(group, gitlabUser.id, AccessLevel.OWNER, membersById)
  }

  private async getAdminRoleIds(project: ProjectWithDetails): Promise<{ adminRoleIds: string[], auditorRoleIds: string[] }> {
    const adminGroupPaths = parseGroupPaths(await this.getAdminGroupPath(project))
    const auditorGroupPaths = parseGroupPaths(await this.getAuditorGroupPath(project))
    const roles = await this.datastore.getAdminRolesByOidcGroups([...adminGroupPaths, ...auditorGroupPaths])
    return generateAdminRoleMapping(roles, adminGroupPaths, auditorGroupPaths)
  }

  private async getAdminGroupPath(project?: ProjectWithDetails): Promise<string> {
    return await this.getAdminOrProjectPluginConfig(project, ADMIN_GROUP_PATH_PLUGIN_KEY) ?? DEFAULT_ADMIN_GROUP_PATH
  }

  private async getAuditorGroupPath(project?: ProjectWithDetails): Promise<string> {
    return await this.getAdminOrProjectPluginConfig(project, AUDITOR_GROUP_PATH_PLUGIN_KEY) ?? DEFAULT_AUDITOR_GROUP_PATH
  }

  private async getAdminOrProjectPluginConfig(project: ProjectWithDetails | undefined, key: string): Promise<string | undefined> {
    const adminPluginConfig = await this.datastore.getAdminPluginConfig(PLUGIN_NAME, key)
    if (adminPluginConfig) return adminPluginConfig
    if (!project) return undefined
    return getProjectPluginConfig(project, key) ?? undefined
  }

  private async getProjectRoleGroupPaths(project: ProjectWithDetails): Promise<{ reporter: Set<string>, developer: Set<string>, maintainer: Set<string> }> {
    const [reporter, developer, maintainer] = await Promise.all([
      this.getProjectReporterGroupPaths(project),
      this.getProjectDeveloperGroupPaths(project),
      this.getProjectMaintainerGroupPaths(project),
    ])

    return {
      reporter,
      developer,
      maintainer,
    }
  }

  private async getProjectReporterGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_REPORTER_GROUP_PATH_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_REPORTER_GROUP_PATH_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_REPORTER_GROUP_PATH_SUFFIX
    return generateProjectRoleGroupPath(project.slug, raw)
  }

  private async getProjectDeveloperGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_DEVELOPER_GROUP_PATH_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_DEVELOPER_GROUP_PATH_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_DEVELOPER_GROUP_PATH_SUFFIX
    return generateProjectRoleGroupPath(project.slug, raw)
  }

  private async getProjectMaintainerGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_MAINTAINER_GROUP_PATH_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_MAINTAINER_GROUP_PATH_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_MAINTAINER_GROUP_PATH_SUFFIX
    return generateProjectRoleGroupPath(project.slug, `${raw},${BASE_MAINTAINER_PROJECT_GROUP_PATH_SUFFIX}`)
  }

  @StartActiveSpan()
  private async purgeOrphanMembers(
    project: ProjectWithDetails,
    group: GroupSchemaWith<'id'>,
    members: MemberSchema[],
  ) {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'project.slug': project.slug,
      'group.id': group.id,
      'members.total': members.length,
    })
    const purgeConfig = getProjectPluginConfig(project, PURGE_PLUGIN_KEY)
    const usernames = new Set([
      ...generateUsernameCandidates(project.owner.email),
      ...project.members.flatMap(m => generateUsernameCandidates(m.user.email)),
    ])
    const emails = new Set([
      project.owner.email.toLowerCase(),
      ...project.members.map(m => m.user.email.toLowerCase()),
    ])
    // Email-less members keep their access by Keycloak id (managed custom attribute):
    // usernames diverge from generateUsernameCandidates on legacy _N suffixes or
    // pre-domain-scheme accounts, so the id is the only stable identity.
    const managedIds = new Set(
      [...project.members.map(m => m.user.id), project.owner.id].filter((id): id is string => Boolean(id)),
    )
    const emaillessMembers = members.filter(member => member.id !== undefined && !member.email && !isOwnedUser(member))
    const managedIdLookups = await Promise.all(emaillessMembers.map(async (member) => {
      // A failed attribute read keeps the member: purge is destructive, an
      // ambiguous match resolves toward not removing.
      const cpnUserId = await this.gitlab.getUserManagedUserId(member.id).catch(() => project.owner.id)
      return { member, cpnUserId }
    }))
    const knownEmaillessIds = new Set(
      managedIdLookups
        .filter(({ cpnUserId }) => cpnUserId !== undefined && managedIds.has(cpnUserId))
        .map(({ member }) => member.id),
    )

    const orphans = members.filter((member) => {
      if (isOwnedUser(member)) return false
      if (usernames.has(member.username)) return false
      if (member.email && emails.has(member.email.toLowerCase())) return false
      if (!member.email && knownEmaillessIds.has(member.id)) return false
      return true
    })
    span?.setAttribute('orphans.count', orphans.length)

    if (specificallyEnabled(purgeConfig)) {
      span?.setAttribute('purge.enabled', true)
      let removedCount = 0
      await Promise.all(orphans.map(async (orphan) => {
        await this.gitlab.removeGroupMember(group, orphan.id)
        removedCount++
        this.logger.log(`Removed a user from the GitLab group (groupId=${group.id}, username=${orphan.username})`)
      }))
      span?.setAttribute('orphans.removed.count', removedCount)
    } else {
      span?.setAttribute('purge.enabled', false)
      let warnedCount = 0
      for (const orphan of orphans) {
        warnedCount++
        this.logger.warn(`User is in the GitLab group but not in the project (purge disabled, username=${orphan.username})`)
      }
      span?.setAttribute('orphans.warned.count', warnedCount)
    }
  }

  @StartActiveSpan()
  private async ensureProjectRepos(project: ProjectWithDetails, group: GroupSchemaWith<'id' | 'full_path'>) {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'project.slug': project.slug,
      'repositories.count': project.repositories.length,
    })
    const projectMirrorCreds = project.repositories.some(r => r.externalRepoUrl)
      ? await this.getOrRotateMirrorCreds(project, group)
      : undefined
    let mirroringEnabledCount = 0
    let mirroringDisabledCount = 0
    for (const repo of project.repositories) {
      const externalHost = this.getExternalRepoHost(repo.externalRepoUrl)
      span?.addEvent('gitlab.repo.reconcile', {
        'repository.name': repo.internalRepoName,
        'repository.isPrivate': repo.isPrivate,
        ...(externalHost ? { 'repository.external.host': externalHost } : {}),
        'repository.external': !!repo.externalRepoUrl,
      })
      await this.gitlab.ensureProjectGroupRepoSettings(project.slug, repo.internalRepoName, {
        ciConfigPath: repo.externalRepoUrl ? GITLAB_CI_CONFIG_PATH : undefined,
      })

      if (repo.externalRepoUrl) {
        span?.setAttribute('repository.mirroring', true)
        mirroringEnabledCount++
        await this.configureRepositoryMirroring(project, repo, group, projectMirrorCreds!)
      } else {
        span?.setAttribute('repository.mirroring', false)
        mirroringDisabledCount++
        await this.vault.deleteGitlabMirrorCreds(project.slug, repo.internalRepoName)
      }
    }
    span?.setAttribute('repositories.mirroring.enabled.count', mirroringEnabledCount)
    span?.setAttribute('repositories.mirroring.disabled.count', mirroringDisabledCount)
  }

  @StartActiveSpan()
  private async purgeOrphanRepos(project: ProjectWithDetails, group: GroupSchemaWith<'id'>) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    const gitlabRepositories = await getAll(this.gitlab.getGroupRepos(group.id))
    span?.setAttribute('gitlab.repositories.count', gitlabRepositories.length)

    // Delete console-owned repos no longer tracked (e.g. console repository deletion).
    const orphanRepos = gitlabRepositories.filter(r => isOwnedRepo(r) && !isSystemRepo(r) && !isDeclaredRepo(project, r))
    span?.setAttribute('orphan.repositories.count', orphanRepos.length)

    let removedCount = 0
    await Promise.all(orphanRepos.map(async (orphan) => {
      try {
        await this.gitlab.deleteProjectGroupRepo(project.slug, orphan.name)
      } catch (err) {
        // GitLab deletion is asynchronous: a repo already marked for deletion by a
        // prior run surfaces a transient 400. Ignore only that; let real errors propagate.
        if (hasGitbeakerCause(err, /already marked for deletion/)) {
          this.logger.warn(`Repository already marked for deletion, skipping (project=${project.slug}, repoName=${orphan.name})`)
          return
        }
        throw err
      }
      removedCount++
      this.logger.log(`Removed a repository from the GitLab project (project=${project.slug}, repoName=${orphan.name})`)
    }))

    span?.setAttribute('orphan.repositories.removed.count', removedCount)
  }

  @StartActiveSpan()
  private async configureRepositoryMirroring(
    project: ProjectWithDetails,
    repo: ProjectWithDetails['repositories'][number],
    group: GroupSchemaWith<'id' | 'full_path'>,
    projectMirrorCreds: MirrorUserSecret,
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('repository.internalRepoName', repo.internalRepoName)
    span?.setAttribute('repository.isPrivate', repo.isPrivate)
    const externalHost = this.getExternalRepoHost(repo.externalRepoUrl)
    if (externalHost) span?.setAttribute('repository.external.host', externalHost)

    const currentVaultSecret = await this.vault.readGitlabMirrorCreds(project.slug, repo.internalRepoName)
    span?.setAttribute('vault.secret.exists', !!currentVaultSecret)
    if (!currentVaultSecret) {
      this.logger.warn(`No existing mirror credentials found in Vault; rotating new credentials (project=${project.slug}, repoName=${repo.internalRepoName})`)
    }

    const externalRepoUrn = repo.externalRepoUrl.split('://')[1]
    const urlBase = this.gitlabConfig.internalUrl ?? this.gitlabConfig.url
    if (!urlBase) throw new GitlabMirrorConfigError('GITLAB_URL is required', 'configureRepositoryMirroring')
    const internalRepoUrn = `${urlBase}/${group.full_path}/${repo.internalRepoName}.git`.split('://')[1]
    span?.setAttribute('repository.externalRepoUrn', externalRepoUrn)
    span?.setAttribute('repository.internalRepoUrn', internalRepoUrn)

    const mirrorSecretData = {
      GIT_INPUT_URL: externalRepoUrn,
      GIT_INPUT_USER: repo.isPrivate ? repo.externalUserName : undefined,
      GIT_INPUT_PASSWORD: currentVaultSecret?.data?.GIT_INPUT_PASSWORD, // Preserve existing password as it's not in DB
      GIT_OUTPUT_URL: internalRepoUrn,
      GIT_OUTPUT_USER: projectMirrorCreds.MIRROR_USER,
      GIT_OUTPUT_PASSWORD: projectMirrorCreds.MIRROR_TOKEN,
    }

    // Write to vault if changed
    // Using simplified check
    await this.vault.writeGitlabMirrorCreds(project.slug, repo.internalRepoName, mirrorSecretData)
    span?.setAttribute('vault.secret.written', true)
  }

  @StartActiveSpan()
  private async ensureSystemRepos(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    await Promise.all([
      this.ensureInfraAppsRepo(project),
      this.ensureMirrorRepo(project),
    ])
  }

  private async ensureInfraAppsRepo(project: ProjectWithDetails) {
    await this.gitlab.ensureProjectGroupSystemRepo(project.slug, INFRA_APPS_REPO_NAME)
  }

  private async ensureMirrorRepo(project: ProjectWithDetails) {
    const mirrorRepo = await this.gitlab.ensureProjectMirrorRepo(project.slug)
    if (mirrorRepo.empty_repo) {
      await this.gitlab.commitMirror(mirrorRepo.id)
    }
    await this.ensureMirrorRepoTriggerToken(project)
  }

  @StartActiveSpan()
  private async ensureMirrorRepoTriggerToken(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    const triggerToken = await this.gitlab.ensureMirrorPipelineTriggerToken(project.slug)
    const gitlabSecret = {
      PROJECT_SLUG: project.slug,
      GIT_MIRROR_PROJECT_ID: triggerToken.repoId,
      GIT_MIRROR_TOKEN: triggerToken.token,
    }
    await this.vault.writeMirrorTriggerToken(project.slug, gitlabSecret)
    span?.setAttribute('vault.secret.written', true)
  }

  @StartActiveSpan()
  private async getOrRotateMirrorCreds(project: ProjectWithDetails, group: GroupSchemaWith<'id'>): Promise<MirrorUserSecret> {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    const currentToken = await this.gitlab.getProjectToken(group, project.slug)
    if (currentToken) {
      const vaultSecret = await this.vault.readTechnReadOnlyCreds(project.slug)
      const expired = this.isMirrorTokenExpiring(vaultSecret)
      span?.setAttribute('mirror.creds.expiring', expired)
      if (vaultSecret && !expired) {
        span?.setAttribute('mirror.creds.rotated', false)
        return vaultSecret.data
      }
      this.logger.warn(`Mirror token invalid, expiring or vault secret missing, revoking (projectSlug=${project.slug}, tokenId=${currentToken.id})`)
      span?.setAttribute('mirror.creds.revoking', true)
      await this.gitlab.revokeProjectToken(group, currentToken.id).catch((err) => {
        this.logger.error(`Failed to revoke stale mirror token (projectSlug=${project.slug}, tokenId=${currentToken.id}): ${err}`)
        span?.setAttribute('mirror.creds.revoke.failed', true)
        throw err
      })
    }
    return this.createMirrorAccessToken(project)
  }

  private isMirrorTokenExpiring(vaultSecret: VaultSecret<MirrorUserSecret> | null | undefined): boolean {
    const createdTimeRaw = vaultSecret?.metadata?.created_time
    if (!createdTimeRaw) return false
    const createdTime = new Date(createdTimeRaw)
    return daysAgo(createdTime) > this.gitlabConfig.mirrorTokenRotationThresholdDays
  }

  @StartActiveSpan()
  private async createMirrorAccessToken(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('mirror.creds.rotated', true)
    const token = await this.gitlab.createMirrorAccessToken(project.slug)
    const creds = {
      MIRROR_USER: token.name,
      MIRROR_TOKEN: token.token,
    }
    await this.vault.writeTechReadOnlyCreds(project.slug, creds)
    span?.setAttribute('vault.secret.written', true)
    return creds
  }

  private getExternalRepoHost(externalRepoUrl: string | null | undefined): string | undefined {
    if (!externalRepoUrl) return undefined
    try {
      return new URL(externalRepoUrl).host
    } catch {
      return undefined
    }
  }
}
