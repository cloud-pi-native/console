import type { OnModuleInit } from '@nestjs/common'
import type { ProjectEventPayload } from '../../core/events/app-events.service'
import type { RequiredPluginResult } from '../../core/plugin/plugin.utils'
import type { SonarqubeUserSecret } from '../vault/vault-client.service'
import type { SonarqubeProjectResult, SonarqubeUser, UpdateUserParams } from './sonarqube-client.service'
import type { ProjectWithDetails } from './sonarqube-datastore.service'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { trace } from '@opentelemetry/api'
import { generateProjectKey, generateRandomPassword } from '../../../utils/crypto.utils'
import { getAll } from '../../../utils/iterable.utils'
import { capturePluginResult } from '../../core/plugin/plugin.utils'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { GitlabClientService } from '../gitlab/gitlab-client.service'
import { VaultClientService } from '../vault/vault-client.service'
import { SonarqubeClientService } from './sonarqube-client.service'
import { SonarqubeDatastoreService } from './sonarqube-datastore.service'
import { SonarqubeError } from './sonarqube-http-client.service'
import {
  ADMIN_GROUP_PATH_PLUGIN_KEY,
  BASE_ADMIN_PROJECT_GROUP_PATH_SUFFIX,
  DEFAULT_ADMIN_GROUP_PATH,
  DEFAULT_PERMISSION_TEMPLATE_NAME,
  DEFAULT_PROJECT_ADMIN_SUFFIX,
  DEFAULT_PROJECT_DEVELOPER_SUFFIX,
  DEFAULT_PROJECT_DEVOPS_SUFFIX,
  DEFAULT_PROJECT_READONLY_SUFFIX,
  DEFAULT_PROJECT_SECURITY_SUFFIX,
  DEFAULT_READONLY_GROUP_PATH,
  DEFAULT_SECURITY_GROUP_PATH,
  DEFAULT_TEMPLATE_PERMISSIONS,
  GLOBAL_ADMIN_PERMISSIONS,
  PLUGIN_NAME,
  PROJECT_ADMIN_PERMISSIONS,
  PROJECT_ADMIN_SUFFIX_PLUGIN_KEY,
  PROJECT_DEVELOPER_PERMISSIONS,
  PROJECT_DEVELOPER_SUFFIX_PLUGIN_KEY,
  PROJECT_DEVOPS_PERMISSIONS,
  PROJECT_DEVOPS_SUFFIX_PLUGIN_KEY,
  PROJECT_READONLY_PERMISSIONS,
  PROJECT_READONLY_SUFFIX_PLUGIN_KEY,
  PROJECT_SECURITY_PERMISSIONS,
  PROJECT_SECURITY_SUFFIX_PLUGIN_KEY,
  READONLY_GROUP_PATH_PLUGIN_KEY,
  ROBOT_PROJECT_PERMISSIONS,
  SECURITY_GROUP_PATH_PLUGIN_KEY,
} from './sonarqube.constants'

interface SonarqubeRolePaths {
  admin: Set<string>
  devops: Set<string>
  developer: Set<string>
  security: Set<string>
  readonly: Set<string>
}

@Injectable()
export class SonarqubeService implements OnModuleInit {
  private readonly logger = new Logger(SonarqubeService.name)

  constructor(
    @Inject(SonarqubeDatastoreService) private readonly datastore: SonarqubeDatastoreService,
    @Inject(SonarqubeClientService) private readonly client: SonarqubeClientService,
    @Inject(VaultClientService) private readonly vault: VaultClientService,
    @Inject(GitlabClientService) private readonly gitlab: GitlabClientService,
  ) {
    this.logger.log('SonarqubeService initialized')
  }

  async onModuleInit() {
    await this.init().catch(error => this.logger.error({ error }, 'SonarQube initialization failed'))
  }

  @StartActiveSpan()
  async init(): Promise<void> {
    this.logger.log('Initializing SonarQube platform configuration')
    const adminGroupPath = await this.getAdminGroupPath()
    const [readonlyGroupPath, securityGroupPath] = await Promise.all([
      this.getReadonlyGroupPath(),
      this.getSecurityGroupPath(),
    ])
    await this.ensureDefaultPermissionTemplate()
    await Promise.all([
      this.ensureGroupWithGlobalPermissions(adminGroupPath, GLOBAL_ADMIN_PERMISSIONS),
      this.ensureGroup(readonlyGroupPath),
      this.ensureGroup(securityGroupPath),
    ])
    this.logger.log('SonarQube platform configuration initialized')
  }

  @OnEvent('project.upsert')
  @OnEvent('repository.upsert')
  @OnEvent('repository.delete')
  async handleUpsert(payload: ProjectEventPayload): Promise<RequiredPluginResult<'sonarqube'>> {
    return capturePluginResult('sonarqube', async () => {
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
    this.logger.log(`SonarQube sync completed for project ${project.slug}`)
  }

  @OnEvent('project.delete')
  async handleDelete(payload: ProjectEventPayload): Promise<RequiredPluginResult<'sonarqube'>> {
    return capturePluginResult('sonarqube', async () => {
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
    await this.deleteProjectGroup(project)
    this.logger.log(`SonarQube deletion completed for project ${project.slug}`)
  }

  // @Cron(CronExpression.EVERY_HOUR)
  @StartActiveSpan()
  async handleCron() {
    const span = trace.getActiveSpan()
    this.logger.log('Starting SonarQube reconciliation')
    await this.init().catch(error => this.logger.error('SonarQube init during cron failed', error))
    const projects = await this.datastore.getAllProjects()
    span?.setAttribute('sonarqube.projects.count', projects.length)
    this.logger.log(`Loaded ${projects.length} projects for SonarQube reconciliation`)
    await this.ensureProjectGroups(projects)
    this.logger.log(`SonarQube reconciliation completed (${projects.length})`)
  }

  @StartActiveSpan()
  private async ensureProjectGroups(projects: ProjectWithDetails[]) {
    const span = trace.getActiveSpan()
    span?.setAttribute('sonarqube.projects.count', projects.length)
    await Promise.all(projects.map(p =>
      this.ensureProjectGroup(p).catch(error =>
        this.logger.error(`Failed to reconcile SonarQube project (slug=${p.slug})`, error),
      ),
    ))
  }

  @StartActiveSpan()
  private async ensureProjectGroup(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    const rolePaths = await this.getProjectRoleGroupPaths(project)
    await Promise.all([
      this.ensureUser(project),
      this.ensureProjectSonarGroups(rolePaths),
      this.ensureProjectRepositories(project, rolePaths),
    ])
  }

  @StartActiveSpan()
  private async deleteProjectGroup(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)

    const sonarProjects = await getAll(this.findProjectsForSlug(project.slug))
    const keys = sonarProjects.map(sp => sp.key)
    await Promise.all(keys.map(async (key) => {
      await this.client.deleteProject({ project: key })
      this.logger.verbose(`Deleted SonarQube repository (key=${key})`)
    }))
    span?.setAttribute('sonarqube.projects.count', keys.length)
    this.logger.log(`Deleted ${keys.length} SonarQube repositories for project ${project.slug}`)

    const user = await this.findUser(project.slug)
    if (user) {
      await this.client.deactivateUser({ login: project.slug })
      this.logger.log(`Deactivated SonarQube user (login=${project.slug})`)
    } else {
      this.logger.verbose(`SonarQube user not found, skipping anonymization (login=${project.slug})`)
    }

    await this.vault.deleteSonarqubeUser(project.slug)
    this.logger.verbose(`Deleted SonarQube vault credentials (slug=${project.slug})`)

    // Last: the groups still carry permissions on the repositories deleted above.
    const rolePaths = await this.getProjectRoleGroupPaths(project)
    const groups = listRoleGroupPaths(rolePaths)
    const results = await Promise.all([...groups].map(group => this.deleteAuthorizationsGroupByName(group)))
    const deletedCount = results.filter(Boolean).length
    this.logger.log(`Deleted ${deletedCount}/${groups.size} SonarQube groups for project ${project.slug}`)
  }

  @StartActiveSpan()
  private async ensureDefaultPermissionTemplate(): Promise<void> {
    this.logger.verbose(`Ensuring SonarQube permission template (name=${DEFAULT_PERMISSION_TEMPLATE_NAME})`)
    const { permissionTemplates } = await this.client.searchPermissionTemplates({ q: DEFAULT_PERMISSION_TEMPLATE_NAME })

    if (permissionTemplates.some(t => t.name.toLowerCase() === DEFAULT_PERMISSION_TEMPLATE_NAME.toLowerCase())) {
      this.logger.verbose(`SonarQube permission template already exists (name=${DEFAULT_PERMISSION_TEMPLATE_NAME})`)
    } else {
      await this.client.ensurePermissionTemplate({ name: DEFAULT_PERMISSION_TEMPLATE_NAME })
      this.logger.log(`Created SonarQube permission template (name=${DEFAULT_PERMISSION_TEMPLATE_NAME})`)
    }
    await Promise.all(DEFAULT_TEMPLATE_PERMISSIONS.map(permission =>
      this.client.addPermissionProjectCreatorToTemplate({ templateName: DEFAULT_PERMISSION_TEMPLATE_NAME, permission }),
    ))
    await Promise.all(DEFAULT_TEMPLATE_PERMISSIONS.map(permission =>
      this.client.addPermissionGroupToTemplate({ groupName: 'sonar-administrators', templateName: DEFAULT_PERMISSION_TEMPLATE_NAME, permission }),
    ))
    await this.client.setPermissionDefaultTemplate({ templateName: DEFAULT_PERMISSION_TEMPLATE_NAME })
    this.logger.log(`SonarQube permission template ensured (name=${DEFAULT_PERMISSION_TEMPLATE_NAME})`)
  }

  @StartActiveSpan()
  private async ensureUser(project: ProjectWithDetails): Promise<void> {
    const user = await this.findUser(project.slug)
    const email = `${project.slug}@cloud-pi-native.fr`
    let newSecret: SonarqubeUserSecret | undefined

    if (!user) {
      this.logger.log(`Creating SonarQube user (login=${project.slug}, email=${email})`)
      const password = generateRandomPassword(30)
      const adopted = await this.client.ensureUser({ email, login: project.slug, name: project.slug, password })
      if (adopted) {
        this.logger.warn(`SonarQube user already exists, applying generated password to adopted account (login=${project.slug})`)
        await this.client.updateUser(adopted.id, { password })
      }
      const token = await this.rotateToken(project.slug)
      newSecret = { SONAR_USERNAME: project.slug, SONAR_PASSWORD: password, SONAR_TOKEN: token }
    } else {
      const updateParams: UpdateUserParams = {}
      // Existing robot accounts created before the per-project email fix still carry the owner's real
      // email, which collides with the owner's SSO login ("already associated with another
      // authentication method", see #2510). Rewrite it to the per-project email on every reconcile.
      // SonarqubeUser.email is derived from the API and can be blank on a collision account; never
      // push a blank email into the v2 users PATCH, which would erase the value instead of fixing it.
      if (user.email !== email && user.email) {
        updateParams.email = email
        this.logger.log(`Reconciling SonarQube user email to ${email} (login=${project.slug})`)
      }
      const existingSecret = await this.vault.readSonarqubeUser(project.slug)
      if (existingSecret) {
        this.logger.verbose(`SonarQube user already exists with vault credentials (login=${project.slug})`)
      } else {
        this.logger.warn(`SonarQube user exists but vault secret is missing, regenerating password and rotating token (login=${project.slug})`)
        updateParams.password = generateRandomPassword(30)
        const token = await this.rotateToken(project.slug)
        newSecret = { SONAR_USERNAME: project.slug, SONAR_PASSWORD: updateParams.password, SONAR_TOKEN: token }
      }
      if (updateParams.email || updateParams.password) {
        await this.client.updateUser(user.id, updateParams)
      }
    }

    if (newSecret) {
      await this.vault.writeSonarqubeUser(project.slug, newSecret)
      this.logger.log(`Stored SonarQube credentials in vault (slug=${project.slug})`)
    }
  }

  private async ensureProjectSonarGroups(rolePaths: SonarqubeRolePaths): Promise<void> {
    await Promise.all([...listRoleGroupPaths(rolePaths)].map(group => this.ensureGroup(group)))
  }

  @StartActiveSpan()
  private async ensureProjectRepositories(project: ProjectWithDetails, rolePaths: SonarqubeRolePaths): Promise<void> {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('repositories.count', project.repositories.length)

    const [readonlyGroupPath, securityGroupPath, existingSonarProjects, sonarSecret, gitlabGroup] = await Promise.all([
      this.getReadonlyGroupPath(),
      this.getSecurityGroupPath(),
      getAll(this.findProjectsForSlug(project.slug)),
      this.vault.readSonarqubeUser(project.slug),
      this.gitlab.ensureProjectGroup(),
    ])

    // SONAR_TOKEN is shared across every repository of the project; expose it once at the group level.
    if (sonarSecret?.data?.SONAR_TOKEN) {
      await this.gitlab.ensureGitlabGroupVariable(
        gitlabGroup.id,
        'SONAR_TOKEN',
        sonarSecret.data.SONAR_TOKEN,
        { masked: true, protected: false, variableType: 'env_var' },
      )
      this.logger.log(`GitLab group CI variable SONAR_TOKEN set (group=${gitlabGroup.full_path})`)
    } else {
      this.logger.warn(`Skipping GitLab CI variable provisioning (no SONAR_TOKEN in vault, project=${project.slug})`)
    }

    const orphans = existingSonarProjects.filter(sp => !project.repositories.some(r => r.internalRepoName === sp.repository))
    if (orphans.length) this.logger.log(`Removing ${orphans.length} orphan SonarQube repositories for project ${project.slug}`)

    await Promise.all([
      ...orphans.map(async (sp) => {
        await this.client.deleteProject({ project: sp.key })
        this.logger.verbose(`Deleted orphan SonarQube repository (key=${sp.key})`)
      }),
      ...project.repositories.map(async (repository) => {
        const projectKey = generateProjectKey(project.slug, repository.internalRepoName)
        if (!existingSonarProjects.some(sp => sp.repository === repository.internalRepoName)) {
          await this.client.ensureProject({
            project: projectKey,
            visibility: 'private',
            name: `${project.slug}-${repository.internalRepoName}`,
            mainbranch: 'main',
          })
          this.logger.log(`Created SonarQube repository (key=${projectKey})`)
        }
        await this.ensureProjectPermissions(projectKey, project.slug, rolePaths, readonlyGroupPath, securityGroupPath)
        this.logger.verbose(`Ensured permissions on SonarQube repository (key=${projectKey})`)
        await this.ensureGitlabCiVariables(project, repository, projectKey, sonarSecret)
      }),
    ])
  }

  private async ensureGitlabCiVariables(
    project: ProjectWithDetails,
    repository: ProjectWithDetails['repositories'][number],
    projectKey: string,
    sonarSecret: { data: SonarqubeUserSecret } | null,
  ): Promise<void> {
    const repo = await this.gitlab.ensureProjectGroupRepo(project.slug, `${project.slug}/${repository.internalRepoName}`)
    const variables: { key: string, value: string, variableType: 'env_var' | 'file', masked: boolean }[] = [
      { key: 'PROJECT_KEY', value: projectKey, variableType: 'env_var', masked: false },
      { key: 'PROJECT_NAME', value: `${project.slug}-${repository.internalRepoName}`, variableType: 'env_var', masked: false },
      { key: 'SONAR_PROJECT_PROPERTIES', value: `sonar.projectKey=${projectKey}\nsonar.qualitygate.wait=true\n`, variableType: 'file', masked: false },
    ]
    if (sonarSecret?.data?.SONAR_TOKEN) {
      variables.push({ key: 'SONAR_TOKEN', value: sonarSecret.data.SONAR_TOKEN, variableType: 'env_var', masked: true })
    }
    await Promise.all(variables.map(async (variable) => {
      await this.gitlab.ensureGitlabRepoVariable(repo.id, variable.key, variable.value, {
        masked: variable.masked,
        protected: false,
        variableType: variable.variableType,
        environmentScope: '*',
      })
      this.logger.log(`GitLab CI variable ${variable.key} set (repoId=${repo.id})`)
    }))
  }

  private async ensureProjectPermissions(
    projectKey: string,
    login: string,
    rolePaths: SonarqubeRolePaths,
    readonlyGroupPath: string,
    securityGroupPath: string,
  ): Promise<void> {
    await Promise.all([
      ...ROBOT_PROJECT_PERMISSIONS.map(permission =>
        this.client.addPermissionUser({ projectKey, permission, login }),
      ),
      ...buildGroupPermissions(rolePaths, readonlyGroupPath, securityGroupPath).flatMap(({ groupName, permissions }) =>
        permissions.map(permission => this.client.addPermissionGroup({ projectKey, permission, groupName })),
      ),
    ])
  }

  private async ensureGroupWithGlobalPermissions(groupName: string, permissions: readonly string[]): Promise<void> {
    await this.ensureGroup(groupName)
    await Promise.all(permissions.map(permission =>
      this.client.addPermissionGroup({ groupName, permission }),
    ))
  }

  private async deleteAuthorizationsGroupByName(name: string): Promise<boolean> {
    const { groups } = await this.client.searchAuthorizationsGroups({ q: name })
    const group = groups.find(g => g.name === name)
    // Deletion must be idempotent: the project DELETE is replayable after a failed
    // cleanup, and the replay finds the groups already removed by the first pass.
    if (!group) {
      this.logger.warn(`SonarQube group already absent, skipping deletion (name=${name})`)
      return false
    }
    try {
      await this.client.deleteAuthorizationsGroupById(group.id)
      return true
    } catch (error) {
      // A concurrent cleanup (or two roles configured on the same group) can remove
      // the group between the search and this DELETE — the 404 is not a real failure.
      if (error instanceof SonarqubeError && error.status === HttpStatus.NOT_FOUND) {
        this.logger.warn(`SonarQube group already absent, skipping deletion (name=${name})`)
        return false
      }
      throw error
    }
  }

  private async ensureGroup(groupName: string): Promise<void> {
    const result = await this.client.searchAuthorizationsGroups({ q: groupName })
    if (result.groups.some(g => g.name === groupName)) {
      this.logger.verbose(`SonarQube group already exists (name=${groupName})`)
    } else {
      await this.client.ensureAuthorizationsGroups({ name: groupName })
      this.logger.log(`Created SonarQube group (name=${groupName})`)
    }
  }

  private async rotateToken(login: string): Promise<string> {
    const name = `Sonar Token for ${login}`
    await this.client.revokeUserToken({ login, name }).catch(() => {})
    const { token } = await this.client.generateUserToken({ login, name })
    this.logger.log(`Rotated SonarQube token (login=${login})`)
    return token
  }

  private async getAdminPluginConfig(key: string): Promise<string | null> {
    return await this.datastore.getAdminPluginConfig(PLUGIN_NAME, key)
  }

  private async getAdminGroupPath(): Promise<string> {
    const config = await this.getAdminPluginConfig(ADMIN_GROUP_PATH_PLUGIN_KEY)
    return config ?? DEFAULT_ADMIN_GROUP_PATH
  }

  private async getReadonlyGroupPath(): Promise<string> {
    const config = await this.getAdminPluginConfig(READONLY_GROUP_PATH_PLUGIN_KEY)
    return config ?? DEFAULT_READONLY_GROUP_PATH
  }

  private async getSecurityGroupPath(): Promise<string> {
    const config = await this.getAdminPluginConfig(SECURITY_GROUP_PATH_PLUGIN_KEY)
    return config ?? DEFAULT_SECURITY_GROUP_PATH
  }

  private async getAdminOrProjectPluginConfig(project: ProjectWithDetails, key: string): Promise<string | undefined> {
    const adminPluginConfig = await this.getAdminPluginConfig(key)
    if (adminPluginConfig) return adminPluginConfig
    return getProjectPluginConfig(project, key) ?? undefined
  }

  private async getProjectRoleGroupPaths(project: ProjectWithDetails): Promise<SonarqubeRolePaths> {
    const [admin, devops, developer, security, readonly] = await Promise.all([
      this.getProjectAdminGroupPaths(project),
      this.getProjectDevopsGroupPaths(project),
      this.getProjectDeveloperGroupPaths(project),
      this.getProjectSecurityGroupPaths(project),
      this.getProjectReadonlyGroupPaths(project),
    ])
    return { admin, devops, developer, security, readonly }
  }

  private async getProjectAdminGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_ADMIN_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_ADMIN_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_ADMIN_SUFFIX
    return generateProjectRoleGroupPath(project.slug, `${raw},${BASE_ADMIN_PROJECT_GROUP_PATH_SUFFIX}`)
  }

  private async getProjectDevopsGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_DEVOPS_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_DEVOPS_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_DEVOPS_SUFFIX
    return generateProjectRoleGroupPath(project.slug, raw)
  }

  private async getProjectDeveloperGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_DEVELOPER_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_DEVELOPER_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_DEVELOPER_SUFFIX
    return generateProjectRoleGroupPath(project.slug, raw)
  }

  private async getProjectSecurityGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_SECURITY_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_SECURITY_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_SECURITY_SUFFIX
    return generateProjectRoleGroupPath(project.slug, raw)
  }

  private async getProjectReadonlyGroupPaths(project: ProjectWithDetails): Promise<Set<string>> {
    const projectConfig = getProjectPluginConfig(project, PROJECT_READONLY_SUFFIX_PLUGIN_KEY)
    const globalConfig = await this.getAdminOrProjectPluginConfig(project, PROJECT_READONLY_SUFFIX_PLUGIN_KEY)
    const raw = projectConfig ?? globalConfig ?? DEFAULT_PROJECT_READONLY_SUFFIX
    return generateProjectRoleGroupPath(project.slug, raw)
  }

  private async findUser(login: string): Promise<SonarqubeUser | undefined> {
    for await (const user of this.client.searchUsers({ q: login })) {
      if (user.login === login) return user
    }
    return undefined
  }

  private async* findProjectsForSlug(projectSlug: string): AsyncGenerator<SonarqubeProjectResult> {
    for await (const project of this.client.searchProject({ q: projectSlug })) {
      yield* filterProjectsOwningSlug([project], projectSlug)
    }
  }
}

// Every SonarQube group the project owns: each path is prefixed with its slug (#3114).
function listRoleGroupPaths(rolePaths: SonarqubeRolePaths): Set<string> {
  // Two configured roles can point to the same group (e.g. devops suffix set to
  // /console/admin): deleting the same group twice races and the loser gets a 404.
  return new Set([
    ...rolePaths.admin,
    ...rolePaths.devops,
    ...rolePaths.developer,
    ...rolePaths.security,
    ...rolePaths.readonly,
  ])
}

function getProjectPluginConfig(project: ProjectWithDetails, key: string) {
  return project.plugins?.find(p => p.key === key)?.value
}

function generateProjectRoleGroupPath(projectSlug: string, rawGroupPathSuffixes: string): Set<string> {
  return new Set(rawGroupPathSuffixes
    .split(',')
    .map(path => path.trim())
    .filter(Boolean)
    .map(suffix => `/${projectSlug}${suffix}`))
}

function buildGroupPermissions(
  rolePaths: SonarqubeRolePaths,
  readonlyGroupPath: string,
  securityGroupPath: string,
): { groupName: string, permissions: readonly string[] }[] {
  return [
    ...[...rolePaths.admin].map(groupName => ({ groupName, permissions: PROJECT_ADMIN_PERMISSIONS })),
    ...[...rolePaths.devops].map(groupName => ({ groupName, permissions: PROJECT_DEVOPS_PERMISSIONS })),
    ...[...rolePaths.developer].map(groupName => ({ groupName, permissions: PROJECT_DEVELOPER_PERMISSIONS })),
    ...[...rolePaths.security].map(groupName => ({ groupName, permissions: PROJECT_SECURITY_PERMISSIONS })),
    ...[...rolePaths.readonly].map(groupName => ({ groupName, permissions: PROJECT_READONLY_PERMISSIONS })),
    { groupName: securityGroupPath, permissions: PROJECT_SECURITY_PERMISSIONS },
    { groupName: readonlyGroupPath, permissions: PROJECT_READONLY_PERMISSIONS },
  ]
}

function filterProjectsOwningSlug(
  components: { key: string }[],
  projectSlug: string,
): SonarqubeProjectResult[] {
  return components.reduce<SonarqubeProjectResult[]>((acc, { key: sonarKey }) => {
    const parts = sonarKey.split('-')
    parts.pop()
    for (let i = parts.length - 1; i > 0; i--) {
      const project = parts.slice(0, i).join('-')
      const repository = parts.slice(i).join('-')
      // recompute the key (with its HMAC suffix) so keys not managed by the
      // console, or owned by a project whose slug is a prefix, are never claimed
      if (generateProjectKey(project, repository) === sonarKey && project === projectSlug) {
        acc.push({ projectSlug, repository, key: sonarKey })
        break
      }
    }
    return acc
  }, [])
}
