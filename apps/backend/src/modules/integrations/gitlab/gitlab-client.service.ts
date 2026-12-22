import type {
  AccessLevel,
  AccessTokenScopes,
  BaseRequestOptions,
  CommitAction,
  CondensedProjectSchema,
  EditUserOptions,
  ExpandedUserSchema,
  Gitlab,
  GroupSchema,
  OffsetPagination,
  PaginationRequestOptions,
  PipelineTriggerTokenSchema,
  SimpleUserSchema,
  VariableType,
} from '@gitbeaker/core'
import type { ConfigType } from '@nestjs/config'
import type { UpsertProjectGroupRepoOptions } from './gitlab.utils'
import { join } from 'node:path'
import { defaultBranchName } from '@cpn-console/shared'
import { Gitlab as GitlabRest } from '@gitbeaker/rest'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { gitlabConfigFactory } from '../../../config/gitlab.config'
import { getErrorResponseStatus } from '../../../utils/http.utils'
import { find } from '../../../utils/iterable.utils'
import { GitlabGroupNotFoundError, GitlabInvalidMirrorError, GitlabMirrorConfigError, GitlabMirrorRepoNotFoundError, GitlabProjectRootConfigError, GitlabRepoPathError, GitlabTargetRepoNotFoundError } from './gitlab-error'
import {
  GITLAB_PAGE_SIZE,
  GROUP_ROOT_CUSTOM_ATTRIBUTE_KEY,
  INFRA_GROUP_CUSTOM_ATTRIBUTE_KEY,
  INFRA_GROUP_PATH,
  MANAGED_BY_CONSOLE_CUSTOM_ATTRIBUTE_KEY,
  MIRROR_REPO_NAME,
  PROJECT_GROUP_CUSTOM_ATTRIBUTE_KEY,
  SPECIAL_REPO_NAMES,
  TOKEN_DESCRIPTION,
  TOPIC_PLUGIN_MANAGED,
  TOPIC_SYSTEM_MANAGED,
  USER_ID_CUSTOM_ATTRIBUTE_KEY,
} from './gitlab.constants'
import { ensure, ensureUsernames, generateGitlabCIConfigContent, generateMirrorScriptContent, hasFileContentChanged, hasGitbeakerCause, isCommitAlreadyApplied, isGitbeakerUnauthorized, isRepoSettingsChanged, unlessNotFound } from './gitlab.utils'

export const GITLAB_REST_CLIENT = Symbol('GITLAB_REST_CLIENT')

type With<T, K extends keyof T> = T & Required<Pick<T, K>>
export type GroupSchemaWith<T extends keyof GroupSchema> = With<GroupSchema, T>
export type CondensedProjectSchemaWith<T extends keyof CondensedProjectSchema> = With<CondensedProjectSchema, T>
export type EditUserOptionsWith<T extends keyof EditUserOptions> = With<EditUserOptions, T>
type UserSchema = SimpleUserSchema | ExpandedUserSchema

export interface OffsetPaginateOptions {
  startPage?: number
  perPage?: number
  maxPages?: number
}

@Injectable()
export class GitlabClientService {
  private readonly logger = new Logger(GitlabClientService.name)

  constructor(
    @Inject(gitlabConfigFactory.KEY) readonly config: ConfigType<typeof gitlabConfigFactory>,
    @Inject(GITLAB_REST_CLIENT) private readonly client: Gitlab,
  ) {
  }

  async ensureGroupCustomAttribute(groupId: number, key: string, value: string): Promise<void> {
    this.logger.verbose(`Ensuring a GitLab group custom attribute (groupId=${groupId}, key=${key})`)
    try {
      await this.client.GroupCustomAttributes.set(groupId, key, value)
    } catch (error) {
      this.logger.debug(`Failed to ensure a GitLab group custom attribute (groupId=${groupId}, key=${key}): ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async ensureProjectCustomAttribute(projectId: number, key: string, value: string): Promise<void> {
    this.logger.verbose(`Ensuring a GitLab project custom attribute (projectId=${projectId}, key=${key})`)
    try {
      await this.client.ProjectCustomAttributes.set(projectId, key, value)
    } catch (error) {
      this.logger.debug(`Failed to ensure a GitLab project custom attribute (projectId=${projectId}, key=${key}): ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async ensureUserCustomAttribute(userId: number, key: string, value: string): Promise<void> {
    this.logger.verbose(`Ensuring a GitLab user custom attribute (userId=${userId}, key=${key})`)
    try {
      await this.client.UserCustomAttributes.set(userId, key, value)
    } catch (error) {
      this.logger.debug(`Failed to ensure a GitLab user custom attribute (userId=${userId}, key=${key}): ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // Returns the Keycloak id stashed on a managed GitLab user. undefined means the
  // attribute is absent (404 → unmanaged account); any other read failure is
  // rethrown so callers (e.g. the purge path) can keep the member instead of
  // mistaking a failed read for an absent identity.
  async getUserManagedUserId(userId: number): Promise<string | undefined> {
    try {
      const attribute = await this.client.UserCustomAttributes.show(userId, USER_ID_CUSTOM_ATTRIBUTE_KEY)
      return attribute.key === USER_ID_CUSTOM_ATTRIBUTE_KEY ? attribute.value : undefined
    } catch (error) {
      if (getErrorResponseStatus(error) === 404) return undefined
      throw error
    }
  }

  private async setManagedUserAttributes(userId: number, cpnUserId: string) {
    await this.ensureUserCustomAttribute(userId, MANAGED_BY_CONSOLE_CUSTOM_ATTRIBUTE_KEY, 'true')
    await this.ensureUserCustomAttribute(userId, USER_ID_CUSTOM_ATTRIBUTE_KEY, cpnUserId)
  }

  private async setManagedInfraProjectAttributes(projectId: number) {
    await this.ensureProjectCustomAttribute(projectId, MANAGED_BY_CONSOLE_CUSTOM_ATTRIBUTE_KEY, 'true')
  }

  private async setManagedProjectAttributes(projectId: number, projectSlug: string) {
    await this.ensureProjectCustomAttribute(projectId, MANAGED_BY_CONSOLE_CUSTOM_ATTRIBUTE_KEY, 'true')
    await this.ensureProjectCustomAttribute(projectId, PROJECT_GROUP_CUSTOM_ATTRIBUTE_KEY, projectSlug)
  }

  private async setManagedGroupAttributes(groupId: number) {
    await this.ensureGroupCustomAttribute(groupId, MANAGED_BY_CONSOLE_CUSTOM_ATTRIBUTE_KEY, 'true')
  }

  private async setManagedRootGroupAttributes(groupId: number) {
    await this.setManagedGroupAttributes(groupId)
    await this.ensureGroupCustomAttribute(groupId, GROUP_ROOT_CUSTOM_ATTRIBUTE_KEY, 'true')
  }

  private async setManagedInfraGroupAttributes(groupId: number) {
    await this.setManagedGroupAttributes(groupId)
    await this.ensureGroupCustomAttribute(groupId, INFRA_GROUP_CUSTOM_ATTRIBUTE_KEY, 'true')
  }

  private async setManagedProjectGroupAttributes(groupId: number, projectSlug: string) {
    await this.setManagedGroupAttributes(groupId)
    await this.ensureGroupCustomAttribute(groupId, PROJECT_GROUP_CUSTOM_ATTRIBUTE_KEY, projectSlug)
  }

  async getGroupByPath(path: string) {
    this.logger.verbose(`Looking up a GitLab group by path ${path}`)
    return unlessNotFound(() => this.client.Groups.show(path))
  }

  private async setManagedGroupAttributesByPath(fullPath: string, groupId: number) {
    if (fullPath === this.config.projectRootDir) {
      await this.setManagedRootGroupAttributes(groupId)
    } else if (fullPath === `${this.config.projectRootDir}/${INFRA_GROUP_PATH}`) {
      await this.setManagedInfraGroupAttributes(groupId)
    } else if (fullPath.startsWith(`${this.config.projectRootDir}/`) && !fullPath.slice(this.config.projectRootDir.length + 1).includes('/')) {
      await this.setManagedProjectGroupAttributes(groupId, fullPath.slice(this.config.projectRootDir.length + 1))
    }
  }

  async createGroup(path: string) {
    this.logger.log(`Creating a GitLab group at path ${path}`)
    return ensure({
      create: async () => {
        const created = await this.client.Groups.create(path, path)
        await this.setManagedGroupAttributesByPath(created.full_path, created.id)
        return created
      },
      reload: () => this.getGroupByPath(path),
      onCollision: () => this.logger.warn(`GitLab group already exists (race); reloading ${path}`),
    })
  }

  async createSubGroup(parentGroup: GroupSchemaWith<'id' | 'full_path'>, name: string, fullPath: string) {
    this.logger.log(`Creating a GitLab subgroup ${fullPath} (parentId=${parentGroup.id})`)
    return ensure({
      create: async () => {
        const created = await this.client.Groups.create(name, name, { parentId: parentGroup.id })
        await this.setManagedGroupAttributesByPath(fullPath, created.id)
        return created
      },
      reload: () => this.getGroupByPath(fullPath),
      onCollision: () => this.logger.warn(`GitLab subgroup already exists (race); reloading ${fullPath}`),
    })
  }

  async ensureGroupByPath(path: string) {
    const parts = path.split('/')
    const rootGroupPath = parts.shift()
    if (!rootGroupPath) throw new GitlabProjectRootConfigError('Invalid projects root dir', 'ensureGroupByPath')

    this.logger.verbose(`Resolving GitLab group path ${path} (depth=${1 + parts.length})`)
    let parentGroup = await this.getGroupByPath(rootGroupPath) ?? await this.createGroup(rootGroupPath)

    let currentFullPath: string
    for (const part of parts) {
      currentFullPath = `${parentGroup.full_path}/${part}`
      parentGroup = await this.getGroupByPath(currentFullPath) ?? await this.createSubGroup(parentGroup, part, currentFullPath)
    }

    this.logger.verbose(`GitLab group path resolved (path=${path}, groupId=${parentGroup.id})`)
    return parentGroup
  }

  async ensureProjectGroup() {
    if (!this.config.projectRootDir) throw new GitlabProjectRootConfigError('projectRootDir not configured', 'ensureProjectGroup')
    return this.ensureGroupByPath(this.config.projectRootDir)
  }

  async ensureProjectSubGroup(subGroupPath: string) {
    const fullPath = this.config.projectRootDir
      ? `${this.config.projectRootDir}/${subGroupPath}`
      : subGroupPath
    return this.ensureGroupByPath(fullPath)
  }

  async ensureProjectGroupPublicUrl(): Promise<string> {
    const projectGroup = await this.ensureProjectGroup()
    return new URL(projectGroup.full_path, this.config.url).toString()
  }

  async ensureInfraGroupRepoPublicUrl(repoName: string): Promise<string> {
    const projectGroup = await this.ensureProjectGroup()
    return new URL(`${projectGroup.full_path}/${INFRA_GROUP_PATH}/${repoName}.git`, this.config.url).toString()
  }

  async ensureProjectGroupInternalRepoUrl(subGroupPath: string, repoName: string): Promise<string> {
    const projectGroup = await this.ensureProjectSubGroup(subGroupPath)
    const urlBase = this.config.internalUrl ?? this.config.url
    if (!urlBase) throw new GitlabMirrorConfigError('GITLAB_URL is required', 'ensureProjectGroupInternalRepoUrl')
    return `${urlBase}/${projectGroup.full_path}/${repoName}.git`
  }

  private async ensureRepo(subGroupPath: string, ciConfigPath?: string) {
    const fullPath = this.config.projectRootDir
      ? `${this.config.projectRootDir}/${subGroupPath}`
      : subGroupPath
    this.logger.verbose(`Resolving a GitLab project repository by path ${fullPath}`)
    const existingRepo = await unlessNotFound(() => this.client.Projects.show(fullPath))
    if (existingRepo) {
      this.logger.verbose(`Found a GitLab project repository (path=${fullPath}, repoId=${existingRepo.id})`)
      return existingRepo
    }
    const repo = await find(
      this.offsetPaginate(opts => this.client.Projects.all({
        search: fullPath,
        orderBy: 'path',
        ...opts,
      })),
      p => p.path_with_namespace === fullPath,
    )
    if (repo) {
      this.logger.verbose(`Found a GitLab project repository via search (path=${fullPath}, repoId=${repo.id})`)
      return repo
    }
    const parts = subGroupPath.split('/')
    const repoName = parts.pop()
    if (!repoName) throw new GitlabRepoPathError('Invalid repo path', 'ensureRepo')
    const parentGroup = await this.ensureProjectSubGroup(parts.join('/'))
    return ensure({
      create: async () => {
        const created = await this.client.Projects.create({
          name: repoName,
          path: repoName,
          namespaceId: parentGroup.id,
          defaultBranch: defaultBranchName,
          ciConfigPath,
        })
        this.logger.log(`Created a GitLab project repository (path=${fullPath}, repoId=${created.id})`)
        return created
      },
      reload: () => this.client.Projects.show(fullPath),
      onCollision: () => this.logger.warn(`GitLab project repository already exists (race); reloading ${fullPath}`),
    })
  }

  async ensureProjectGroupRepo(projectSlug: string, subGroupPath: string, ciConfigPath?: string) {
    const repo = await this.ensureRepo(subGroupPath, ciConfigPath)
    await this.setManagedProjectAttributes(repo.id, projectSlug)
    return repo
  }

  async ensureInfraGroupRepo(path: string) {
    const fullPath = join(INFRA_GROUP_PATH, path)
    const repo = await this.ensureRepo(fullPath)
    await this.setManagedInfraProjectAttributes(repo.id)
    return repo
  }

  async findInfraGroupRepo(subGroupPath: string) {
    const fullPath = this.config.projectRootDir
      ? `${this.config.projectRootDir}/${subGroupPath}`
      : subGroupPath
    return unlessNotFound(() => this.client.Projects.show(fullPath))
  }

  async deleteInfraGroupRepo(zoneSlug: string) {
    const subGroupPath = join(INFRA_GROUP_PATH, zoneSlug)
    const repo = await this.findInfraGroupRepo(subGroupPath)
    if (!repo) {
      this.logger.log(`GitLab infra repository not found for zone ${zoneSlug}; cleanup is a no-op`)
      return
    }
    await this.client.Projects.remove(repo.id)
    // GitLab requires the full path including the projects root group for permanent
    // removal, and an already-scheduled deletion counts as a completed cleanup.
    return unlessNotFound(() => this.client.Projects.remove(repo.id, { permanentlyRemove: true, fullPath: `${repo.path_with_namespace}-deletion_scheduled-${repo.id}` }))
  }

  async createGroupRepo(groupId: number, repoName: string, description?: string) {
    this.logger.log(`Creating a GitLab repository in a standalone group (groupId=${groupId}, repoName=${repoName})`)
    return ensure({
      create: () => this.client.Projects.create({
        name: repoName,
        path: repoName,
        namespaceId: groupId,
        description,
        defaultBranch: defaultBranchName,
      }),
      reload: () => find(
        this.offsetPaginate(opts => this.client.Projects.all({
          search: repoName,
          orderBy: 'path',
          ...opts,
        })),
        p => p.name === repoName,
      ),
      onCollision: () => this.logger.warn(`GitLab repository already exists (race); reloading (groupId=${groupId}, repoName=${repoName})`),
    })
  }

  async getFile(repo: CondensedProjectSchemaWith<'id'>, filePath: string, ref: string = 'main') {
    try {
      return await this.client.RepositoryFiles.show(repo.id, filePath, ref)
    } catch (error) {
      if (hasGitbeakerCause(error, 'Not Found')) {
        this.logger.debug(`GitLab file not found (repoId=${repo.id}, ref=${ref}, filePath=${filePath})`)
        return
      }
      throw error
    }
  }

  async maybeCreateCommit(
    repo: CondensedProjectSchemaWith<'id'>,
    message: string,
    actions: CommitAction[],
    ref: string = 'main',
  ): Promise<void> {
    if (actions.length === 0) {
      this.logger.debug(`No GitLab commit actions to create (repoId=${repo.id}, ref=${ref})`)
      return
    }
    this.logger.log(`Creating a GitLab commit (repoId=${repo.id}, ref=${ref}, actions=${actions.length})`)
    try {
      await this.client.Commits.create(repo.id, ref, message, actions)
    } catch (error) {
      // Two overlapping syncs can both see a file absent and both emit a `create`
      // action; the loser's Commits.create collides with the winner's commit (400).
      // Treat that as already-committed and continue when the file is now present.
      if (isCommitAlreadyApplied(error)) {
        const createAction = actions.find(action => action.action === 'create')
        if (!createAction || await this.getFile(repo, createAction.filePath, ref)) {
          this.logger.warn(`GitLab commit already applied (race); continuing (repoId=${repo.id}, ref=${ref})`)
          return
        }
      }
      throw error
    }
    this.logger.verbose(`GitLab commit created (repoId=${repo.id}, ref=${ref}, actions=${actions.length})`)
  }

  async generateCreateOrUpdateAction(repo: CondensedProjectSchemaWith<'id'>, ref: string, filePath: string, content: string): Promise<CommitAction | null> {
    const file = await this.getFile(repo, filePath, ref)
    if (file && !hasFileContentChanged(file, content)) {
      this.logger.debug(`GitLab file is up to date; skipping commit action (repoId=${repo.id}, ref=${ref}, filePath=${filePath})`)
      return null
    }
    this.logger.verbose(`Prepared a GitLab commit action (repoId=${repo.id}, ref=${ref}, filePath=${filePath}, action=${file ? 'update' : 'create'})`)
    return {
      action: file ? 'update' : 'create',
      filePath,
      content,
    }
  }

  async listFiles(repo: CondensedProjectSchemaWith<'id'>, options: { path?: string, recursive?: boolean, ref?: string } = {}) {
    try {
      const path = options.path ?? '/'
      const recursive = options.recursive ?? false
      const ref = options.ref ?? 'main'
      this.logger.verbose(`Listing GitLab repository tree (repoId=${repo.id}, ref=${ref}, path=${path}, recursive=${recursive})`)
      const files = await this.client.Repositories.allRepositoryTrees(repo.id, {
        path: options.path ?? '/',
        recursive: options.recursive ?? false,
        ref: options.ref ?? 'main',
      })
      this.logger.verbose(`Listed GitLab repository tree (repoId=${repo.id}, ref=${ref}, path=${path}, count=${files.length})`)
      return files
    } catch (error) {
      if (hasGitbeakerCause(error, 'Not Found') || hasGitbeakerCause(error, '404 Tree Not Found')) {
        return []
      }
      throw error
    }
  }

  async getProjectGroup(projectSlug: string): Promise<GroupSchema | undefined> {
    const parentGroup = await this.ensureProjectGroup()
    return await find(
      this.offsetPaginate(opts => this.client.Groups.allSubgroups(parentGroup.id, opts)),
      g => g.name === projectSlug,
    )
  }

  async deleteGroup(group: GroupSchemaWith<'id' | 'full_path'>): Promise<void> {
    this.logger.verbose(`Deleting GitLab group ${group.full_path} (groupId=${group.id})`)
    await unlessNotFound(() => this.client.Groups.remove(group.id))
    return unlessNotFound(() => this.client.Groups.remove(group.id, {
      permanentlyRemove: true,
      fullPath: `${group.full_path}-deletion_scheduled-${group.id}`,
    }))
  }

  async getGroupMembers(group: GroupSchemaWith<'id'>) {
    this.logger.verbose(`Loading GitLab group members (groupId=${group.id})`)
    return this.client.GroupMembers.all(group.id)
  }

  async addGroupMember(group: GroupSchemaWith<'id'>, userId: number, accessLevel: Exclude<AccessLevel, AccessLevel.ADMIN>) {
    this.logger.verbose(`Adding a GitLab group member (groupId=${group.id}, userId=${userId}, accessLevel=${accessLevel})`)
    return this.client.GroupMembers.add(group.id, userId, accessLevel)
  }

  async editGroupMember(group: GroupSchemaWith<'id'>, userId: number, accessLevel: Exclude<AccessLevel, AccessLevel.ADMIN>) {
    this.logger.verbose(`Editing a GitLab group member (groupId=${group.id}, userId=${userId}, accessLevel=${accessLevel})`)
    return this.client.GroupMembers.edit(group.id, userId, accessLevel)
  }

  async removeGroupMember(group: GroupSchemaWith<'id'>, userId: number) {
    this.logger.verbose(`Removing a GitLab group member (groupId=${group.id}, userId=${userId})`)
    return this.client.GroupMembers.remove(group.id, userId)
  }

  async getUserByEmail(email: string) {
    // Fuzzy search matches username and display name too; only an exact
    // email hit is safe on destructive paths (member removal).
    const users = await this.client.Users.all({ search: email, orderBy: 'username' })
    return users.find(user => user.email === email) as UserSchema | undefined
  }

  async createUser(user: EditUserOptions) {
    this.logger.log(`Creating a GitLab user (email=${user.email}, username=${user.username})`)
    return await this.client.Users.create({
      ...user,
      canCreateGroup: false,
      forceRandomPassword: true,
      projectsLimit: 0,
      skipConfirmation: true,
    }) as UserSchema
  }

  async ensureUser(
    user: Omit<EditUserOptionsWith<'email' | 'username' | 'name'>, 'externUid' | 'provider'>,
    options: { cpnUserId: string },
  ) {
    const existing = await this.getUserByEmail(user.email)

    const editOptions: EditUserOptions = {
      ...user,
      externUid: user.email,
      provider: 'openid_connect',
    }
    // Username collisions come from legacy-style local-part usernames; on a
    // collision the same-email race check runs first, else the next candidate.
    const gitlabUser = existing ?? await ensureUsernames(
      { email: user.email, username: editOptions.username },
      username => this.createUser({ ...editOptions, username }),
      () => this.getUserByEmail(user.email),
      { maxSuffixes: this.config.usernameCollisionSuffixes },
    )

    if (existing) {
      // The generated username is a creation candidate only: a GitLab account
      // found by email keeps its current username — renaming it through the edit
      // path would reintroduce the 409 this flow exists to absorb.
      const renameSafeOptions: EditUserOptions = { ...editOptions }
      delete renameSafeOptions.username
      const hasDiff = Object.entries(renameSafeOptions).some(([key, value]) => {
        if (value === undefined) return false
        return existing[key] !== value
      })
      if (hasDiff) {
        await this.client.Users.edit(gitlabUser.id, renameSafeOptions)
      }
    }
    await this.setManagedUserAttributes(gitlabUser.id, options.cpnUserId)
    return gitlabUser
  }

  async* getRepos(projectSlug: string) {
    const group = await this.ensureProjectSubGroup(projectSlug)
    yield* this.getGroupRepos(group.id)
  }

  async* getGroupRepos(groupId: number) {
    const repos = this.offsetPaginate(opts => this.client.Groups.allProjects(groupId, { simple: false, ...opts }))
    for await (const repo of repos) {
      yield repo
    }
  }

  async ensureProjectGroupRepoSettings(projectSlug: string, repoName: string, options: UpsertProjectGroupRepoOptions = {}) {
    const fullPath = `${projectSlug}/${repoName}`
    const repo = await this.ensureProjectGroupRepo(projectSlug, fullPath, options.ciConfigPath)
    if (!isRepoSettingsChanged(repo, repoName, options)) {
      this.logger.verbose(`GitLab project repository settings unchanged; skipping edit (path=${fullPath}, repoId=${repo.id})`)
      return repo
    }
    const updated = await this.client.Projects.edit(repo.id, {
      name: repoName,
      path: repoName,
      topics: [TOPIC_PLUGIN_MANAGED, ...(options.extraTopics ?? [])],
      description: options.description,
      ciConfigPath: options.ciConfigPath ?? '',
    })
    return updated
  }

  // System repos (mirror, infra-apps, observability values, ...) are console-owned plumbing:
  // created in the project subgroup but never listed in project.repositories, so the orphan
  // purge must never delete them. They carry the dedicated system-managed topic; any plugin
  // can opt its system repo in by upserting it through this wrapper.
  async ensureProjectGroupSystemRepo(projectSlug: string, repoName: string, options: Omit<UpsertProjectGroupRepoOptions, 'extraTopics'> = {}) {
    return this.ensureProjectGroupRepoSettings(projectSlug, repoName, { ...options, extraTopics: [TOPIC_SYSTEM_MANAGED] })
  }

  async deleteProjectGroupRepo(projectSlug: string, repoName: string) {
    const fullPath = this.config.projectRootDir
      ? `${this.config.projectRootDir}/${projectSlug}/${repoName}`
      : `${projectSlug}/${repoName}`
    const repo = await unlessNotFound(() => this.client.Projects.show(fullPath))
      ?? await find(
        this.offsetPaginate(opts => this.client.Projects.all({
          search: fullPath,
          orderBy: 'path',
          ...opts,
        })),
        p => p.path_with_namespace === fullPath,
      )
    if (!repo) {
      this.logger.log(`GitLab repository already absent, skipping deletion (path=${fullPath})`)
      return
    }
    await unlessNotFound(() => this.client.Projects.remove(repo.id))
    // GitLab requires the full path (including the projects root group), not the group-relative one.
    return unlessNotFound(() => this.client.Projects.remove(repo.id, { permanentlyRemove: true, fullPath: `${repo.path_with_namespace}-deletion_scheduled-${repo.id}` }))
  }

  // CI Variables
  public async ensureGitlabGroupVariable(
    groupId: number,
    key: string,
    value: string,
    options: { masked: boolean, protected: boolean, variableType: VariableType },
  ): Promise<void> {
    try {
      await this.client.GroupVariables.create(groupId, key, value, {
        variableType: options.variableType,
        masked: options.masked,
        protected: options.protected,
      })
      return
    } catch (error) {
      // GitLab enforces (key, environment_scope) uniqueness; a concurrent or prior
      // reconcile may have created the variable between our read and this create.
      // Tolerate it like every other ensure* writer: re-read once and reconcile
      // instead of failing the whole sync.
      if (!hasGitbeakerCause(error, 'has already been taken')) throw error
      this.logger.warn(`GitLab group variable already exists (race); reloading (groupId=${groupId}, key=${key})`)
    }
    const current = await unlessNotFound(() => this.client.GroupVariables.show(groupId, key))
    if (current?.masked === options.masked
      && current.value === value
      && current.protected === options.protected
      && current.variable_type === options.variableType) {
      return
    }
    await this.client.GroupVariables.edit(groupId, key, value, {
      variableType: options.variableType,
      masked: options.masked,
      protected: options.protected,
      filter: { environment_scope: '*' },
    })
  }

  public async ensureGitlabRepoVariable(
    repoId: number,
    key: string,
    value: string,
    options: { masked: boolean, protected: boolean, variableType: VariableType, environmentScope: string },
  ): Promise<void> {
    try {
      await this.client.ProjectVariables.create(repoId, key, value, {
        variableType: options.variableType,
        masked: options.masked,
        protected: options.protected,
        environmentScope: options.environmentScope,
      })
      return
    } catch (error) {
      // GitLab enforces (key, environment_scope) uniqueness; a concurrent or prior
      // reconcile may have created the variable between our read and this create.
      // Tolerate it like every other ensure* writer: re-read once and reconcile
      // instead of failing the whole sync.
      if (!hasGitbeakerCause(error, 'has already been taken')) throw error
      this.logger.warn(`GitLab repo variable already exists (race); reloading (repoId=${repoId}, key=${key})`)
    }
    const current = await unlessNotFound(() => this.client.ProjectVariables.show(repoId, key, { filter: { environment_scope: options.environmentScope } }))
    if (current?.masked === options.masked
      && current.value === value
      && current.protected === options.protected
      && current.variable_type === options.variableType) {
      return
    }
    await this.client.ProjectVariables.edit(repoId, key, value, {
      variableType: options.variableType,
      masked: options.masked,
      protected: options.protected,
      environmentScope: options.environmentScope,
      filter: { environment_scope: options.environmentScope },
    })
  }

  async readGroupVariable(groupId: number, key: string) {
    return unlessNotFound(() => this.client.GroupVariables.show(groupId, key))
  }

  async readProjectVariables(repoId: number, environmentScope: string) {
    const all = await this.client.ProjectVariables.all(repoId)
    return all.filter(variable => variable.environment_scope === environmentScope)
  }

  async commitMirror(repoId: number) {
    this.logger.log(`Creating a GitLab mirror bootstrap commit (repoId=${repoId})`)
    const actions: CommitAction[] = [
      {
        action: 'create',
        filePath: '.gitlab-ci.yml',
        content: generateGitlabCIConfigContent(),
        execute_filemode: false,
      },
      {
        action: 'create',
        filePath: 'mirror.sh',
        content: generateMirrorScriptContent(),
        execute_filemode: true,
      },
    ]

    await this.client.Commits.create(
      repoId,
      'main',
      'ci: :construction_worker: first mirror',
      actions,
    )
    this.logger.verbose(`GitLab mirror bootstrap commit created (repoId=${repoId}, actions=${actions.length})`)
  }

  async ensureProjectMirrorRepo(projectSlug: string) {
    return this.ensureProjectGroupSystemRepo(projectSlug, MIRROR_REPO_NAME)
  }

  async getProjectToken(group: GroupSchemaWith<'id'>, projectSlug: string) {
    return find(
      this.offsetPaginate<{ name: string, id: number, active: boolean, revoked: boolean }>(
        opts => this.client.GroupAccessTokens.all(group.id, opts) as unknown as Promise<{ data: { name: string, id: number, active: boolean, revoked: boolean }[], paginationInfo: OffsetPagination }>,
      ),
      token => token.name === `${projectSlug}-bot` && token.active && !token.revoked,
    )
  }

  async createProjectToken(group: GroupSchemaWith<'id'>, tokenName: string, scopes: AccessTokenScopes[]) {
    const expiryDate = new Date(Date.now() + this.config.mirrorTokenExpirationDays * 24 * 60 * 60 * 1000)
    this.logger.log(`Creating a GitLab group access token (groupId=${group.id}, tokenName=${tokenName}, expiry=${expiryDate.toISOString().slice(0, 10)})`)
    return this.client.GroupAccessTokens.create(group.id, tokenName, scopes, expiryDate.toISOString().slice(0, 10))
  }

  async createMirrorAccessToken(projectSlug: string) {
    const tokenName = `${projectSlug}-bot`
    const group = await this.getProjectGroup(projectSlug)
    if (!group) throw new GitlabGroupNotFoundError(`Unable to retrieve gitlab project group for ${projectSlug}`, 'createMirrorAccessToken')
    return this.createProjectToken(group, tokenName, ['write_repository', 'read_repository', 'read_api'])
  }

  async revokeProjectToken(group: GroupSchemaWith<'id'>, tokenId: number): Promise<void> {
    this.logger.log(`Revoking a GitLab group access token (groupId=${group.id}, tokenId=${tokenId})`)
    await this.client.GroupAccessTokens.revoke(group.id, tokenId)
  }

  async validateProjectToken(token: string): Promise<boolean> {
    // gitbeaker has no per-call auth override, so validation needs a client bound to the candidate token
    const client = new GitlabRest({ token, host: this.config.internalUrl ?? this.config.url })
    try {
      const self = await client.PersonalAccessTokens.show()
      return self.active && !self.revoked
    } catch (error) {
      if (isGitbeakerUnauthorized(error)) return false
      throw error
    }
  }

  /**
   * The `mirror` repo id travels with the token: it is what callers persist as
   * `GIT_MIRROR_PROJECT_ID`, and `PipelineTriggerTokenSchema` does not carry it.
   */
  async ensureMirrorPipelineTriggerToken(projectSlug: string): Promise<PipelineTriggerTokenSchema & { repoId: number }> {
    const mirrorRepo = await this.ensureProjectMirrorRepo(projectSlug)
    this.logger.verbose(`Resolving a GitLab pipeline trigger token (projectSlug=${projectSlug}, repoId=${mirrorRepo.id})`)
    const currentTriggerToken = await find(
      this.offsetPaginate<PipelineTriggerTokenSchema>(opts => this.client.PipelineTriggerTokens.all(mirrorRepo.id, opts)),
      token => token.description === TOKEN_DESCRIPTION,
    )
    if (currentTriggerToken) {
      this.logger.verbose(`GitLab pipeline trigger token found (projectSlug=${projectSlug}, repoId=${mirrorRepo.id})`)
      return { ...currentTriggerToken, repoId: mirrorRepo.id }
    }
    const created = await this.client.PipelineTriggerTokens.create(mirrorRepo.id, TOKEN_DESCRIPTION)
    this.logger.log(`GitLab pipeline trigger token created (projectSlug=${projectSlug}, repoId=${mirrorRepo.id})`)
    return { ...created, repoId: mirrorRepo.id }
  }

  /**
   * Triggers the mirroring pipeline for one repository of a project.
   *
   * The mirroring is not performed against the target repo directly: the project's
   * `mirror` repo carries the pipeline, which is started with the target designated by the `PROJECT_NAME` variable.
   * `SPECIAL_REPO_NAMES` are the console's own plumbing repositories — mirroring one of
   * them would have the pipeline act on itself or on the infra repo, so it is refused.
   */
  async triggerMirror(projectSlug: string, targetRepo: string, syncAllBranches: boolean, branchName?: string) {
    if (SPECIAL_REPO_NAMES.includes(targetRepo)) {
      throw new GitlabInvalidMirrorError('User requested for invalid mirroring', 'triggerMirror')
    }
    this.logger.log(`Triggering a GitLab mirror pipeline (projectSlug=${projectSlug}, targetRepo=${targetRepo}, syncAllBranches=${syncAllBranches})`)

    let mirror: CondensedProjectSchemaWith<'id'> | undefined
    let target: CondensedProjectSchemaWith<'id'> | undefined
    for await (const repo of this.getRepos(projectSlug)) {
      if (repo.name === MIRROR_REPO_NAME) mirror = repo
      if (repo.name === targetRepo) target = repo
    }
    if (!mirror) throw new GitlabMirrorRepoNotFoundError('Unable to find mirror repository', 'triggerMirror')
    if (!target) throw new GitlabTargetRepoNotFoundError('Unable to find target repository', 'triggerMirror')

    const pipeline = await this.client.Pipelines.create(mirror.id, 'main', {
      variables: [
        { key: 'SYNC_ALL', value: syncAllBranches.toString() },
        { key: 'GIT_BRANCH_DEPLOY', value: branchName ?? '' },
        { key: 'PROJECT_NAME', value: targetRepo },
      ],
    })
    this.logger.verbose(`GitLab mirror pipeline created (projectSlug=${projectSlug}, targetRepo=${targetRepo}, pipelineId=${pipeline.id})`)
    return pipeline
  }

  private async* offsetPaginate<T>(
    request: (options: PaginationRequestOptions<'offset'> & BaseRequestOptions<true>) => Promise<{ data: T[], paginationInfo: OffsetPagination }>,
    options?: OffsetPaginateOptions,
  ): AsyncGenerator<T> {
    let page: number | null = options?.startPage ?? 1
    let pagesFetched = 0
    let total = 0

    this.logger.debug(`Pagination start (page=${page})`)

    while (page !== null) {
      if (options?.maxPages && pagesFetched >= options.maxPages) {
        page = null
        continue
      }

      try {
        const { data, paginationInfo } = await request({
          page,
          perPage: options?.perPage ?? GITLAB_PAGE_SIZE,
          maxPages: options?.maxPages,
          showExpanded: true,
          pagination: 'offset',
        })

        pagesFetched += 1
        total += data.length

        const nextPage = paginationInfo.next ?? null
        this.logger.debug(`Pagination page fetched (page=${page}, nextPage=${nextPage ?? 'null'}, items=${data.length}, total=${total})`)

        for (const item of data) {
          yield item
        }

        page = nextPage
      } catch (error) {
        if (error instanceof Error) {
          this.logger.error(`Pagination request failed (page=${page}): ${error.message}`, error.stack)
        } else {
          this.logger.error(`Pagination request failed (page=${page}): ${String(error)}`)
        }
        throw error
      }
    }

    this.logger.debug(`Pagination done (total=${total})`)
  }
}
