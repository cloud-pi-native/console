import type {
  SONARQUBE_PROJECT_QUALIFIER_APPLICATION,
  SONARQUBE_PROJECT_QUALIFIER_BRANCH,
  SONARQUBE_PROJECT_QUALIFIER_DIRECTORY,
  SONARQUBE_PROJECT_QUALIFIER_FILE,
  SONARQUBE_PROJECT_QUALIFIER_LIBRARY,
  SONARQUBE_PROJECT_QUALIFIER_PROJECT,
  SONARQUBE_PROJECT_QUALIFIER_SUB_VIEW,
  SONARQUBE_PROJECT_QUALIFIER_UNIT_TEST,
  SONARQUBE_PROJECT_QUALIFIER_VIEW,
} from './sonarqube.constants'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { SonarqubeError, SonarqubeHttpClientService } from './sonarqube-http-client.service'
import { SONARQUBE_MAX_PAGES, SONARQUBE_PAGE_SIZE } from './sonarqube.constants'
import { ensure } from './sonarqube.utils'

export interface SonarqubePaging {
  pageIndex: number
  pageSize: number
  total: number
}

export interface SonarqubeGroup {
  id: string
  name: string
  description: string
  membersCount: number
  default: boolean
}

export interface SonarqubeUser {
  id: string
  login: string
  name: string
  active: boolean
  email: string
  local: boolean
  managed: boolean
}

export type SonarqubeProjectQualifier
  = | typeof SONARQUBE_PROJECT_QUALIFIER_APPLICATION
    | typeof SONARQUBE_PROJECT_QUALIFIER_BRANCH
    | typeof SONARQUBE_PROJECT_QUALIFIER_DIRECTORY
    | typeof SONARQUBE_PROJECT_QUALIFIER_FILE
    | typeof SONARQUBE_PROJECT_QUALIFIER_LIBRARY
    | typeof SONARQUBE_PROJECT_QUALIFIER_PROJECT
    | typeof SONARQUBE_PROJECT_QUALIFIER_UNIT_TEST
    | typeof SONARQUBE_PROJECT_QUALIFIER_VIEW
    | typeof SONARQUBE_PROJECT_QUALIFIER_SUB_VIEW

export interface SonarqubeProject {
  key: string
  name: string
  qualifier: SonarqubeProjectQualifier
  visibility: 'private' | 'public'
  lastAnalysisDate?: string
  revision?: string
}

export interface SonarqubeProjectResult {
  projectSlug: string
  repository: string
  key: string
}

export interface SonarqubeGeneratedToken {
  token: string
  login: string
  name: string
}

type BaseParams = Record<string, string | number | boolean | undefined>

export interface SearchAuthorizationsGroupsParams extends BaseParams {
  q?: string
  page?: number
  pageSize?: number
}

export interface CreateAuthorizationsGroupsParams extends BaseParams {
  name: string
  description?: string
}

export interface CreatePermissionTemplateParams extends BaseParams {
  name: string
  description?: string
  projectKeyPattern?: string
}

export interface SearchPermissionTemplatesParams extends BaseParams {
  q?: string
}

export interface SetPermissionDefaultTemplateParams extends BaseParams {
  templateName: string
  projectKeyPattern?: string
}

export interface AddPermissionProjectCreatorToTemplateParams extends BaseParams {
  templateName: string
  permission: string
}

export interface AddPermissionGroupToTemplateParams extends BaseParams {
  groupName: string
  templateName: string
  permission: string
}

export interface AddPermissionGroupParams extends BaseParams {
  groupName: string
  permission: string
  projectKey?: string
}

export interface AddPermissionUserParams extends BaseParams {
  projectKey: string
  permission: string
  login: string
}

export interface SearchUsersParams extends BaseParams {
  q?: string
  page?: number
  pageSize?: number
}

export interface CreateUserParams extends BaseParams {
  email: string
  login: string
  name: string
  password: string
}

export interface UpdateUserParams extends BaseParams {
  email?: string
}

export interface DeactivateUserParams extends BaseParams {
  anonymize?: boolean
}

export interface RevokeUserTokenParams extends BaseParams {
  login: string
  name: string
}

export interface GenerateUserTokenParams extends BaseParams {
  login: string
  name: string
}

export interface SearchProjectParams extends BaseParams {
  q?: string
  page?: number
  pageSize?: number
}

export interface CreateProjectParams extends BaseParams {
  project: string
  visibility: string
  name: string
  mainbranch: string
}

export interface DeleteProjectParams extends BaseParams {
  project: string
}

export interface SearchProjectPermissionsParams extends BaseParams {
  projectKey: string
  permission?: string
  q?: string
  page?: number
  pageSize?: number
}

export interface SonarqubePermissionBinding {
  name?: string
  login?: string
  permissions?: string[]
}

export interface SearchProjectPermissionGroupsResponse {
  paging: SonarqubePaging
  groups: SonarqubePermissionBinding[]
}

export interface SearchProjectPermissionUsersResponse {
  paging: SonarqubePaging
  users: SonarqubePermissionBinding[]
}

export interface DeleteAuthorizationsGroupParams extends BaseParams {
  name: string
}

export interface SearchAuthorizationsGroupsResponse {
  paging: SonarqubePaging
  groups: SonarqubeGroup[]
}

export interface SonarqubePermissionTemplate {
  id: string
  name: string
  description?: string
}

export interface SearchPermissionTemplatesResponse {
  permissionTemplates: SonarqubePermissionTemplate[]
}

export interface SearchUsersResponse {
  paging: SonarqubePaging
  users: SonarqubeUser[]
}

export interface SearchProjectResponse {
  paging: SonarqubePaging
  components: SonarqubeProject[]
}

@Injectable()
export class SonarqubeClientService {
  private readonly logger = new Logger(SonarqubeClientService.name)

  constructor(
    @Inject(SonarqubeHttpClientService) private readonly http: SonarqubeHttpClientService,
  ) {}

  private async* paginate<T>(fetchPage: (page: number, pageSize: number) => Promise<T[]>): AsyncGenerator<T> {
    const pageSize = SONARQUBE_PAGE_SIZE
    let page = 1
    let pagesFetched = 0
    this.logger.debug('Pagination start', { action: 'paginate' })
    // hard cap (1000 * 100) guards a misbehaving endpoint that always returns a full page; raise if a project legitimately exceeds 100k items
    while (pagesFetched < SONARQUBE_MAX_PAGES) {
      try {
        const items = await fetchPage(page, pageSize)
        pagesFetched += 1
        this.logger.debug('Pagination page fetched', { action: 'paginate', page, items: items.length, pageSize, pagesFetched })
        for (const item of items) yield item
        if (items.length < pageSize) break
        page += 1
      } catch (error) {
        this.logger.error('Pagination request failed', { action: 'paginate', page, err: error })
        throw error
      }
    }
    if (pagesFetched >= SONARQUBE_MAX_PAGES) {
      this.logger.error('Pagination hit max page cap, stopping early', { action: 'paginate', pagesFetched })
    }
    this.logger.debug('Pagination done', { action: 'paginate', pagesFetched })
  }

  @StartActiveSpan()
  searchAuthorizationsGroups(params: SearchAuthorizationsGroupsParams) {
    return this.http.fetch<SearchAuthorizationsGroupsResponse>('v2/authorizations/groups', { query: params }).then(res => res.data!)
  }

  @StartActiveSpan()
  async ensureAuthorizationsGroups(params: CreateAuthorizationsGroupsParams): Promise<void> {
    await ensure<SonarqubeGroup | undefined>({
      create: async () => {
        await this.http.fetch('v2/authorizations/groups', { method: 'POST', body: params })
        return undefined
      },
      reload: async () => {
        const { groups } = await this.searchAuthorizationsGroups({ q: params.name })
        return groups.find(g => g.name === params.name)
      },
    })
  }

  @StartActiveSpan()
  async ensurePermissionTemplate(params: CreatePermissionTemplateParams): Promise<void> {
    await ensure<SonarqubePermissionTemplate | undefined>({
      create: async () => {
        await this.http.fetch('permissions/create_template', { method: 'POST', query: params })
        return undefined
      },
      reload: async () => {
        const { permissionTemplates } = await this.searchPermissionTemplates({ q: params.name })
        return permissionTemplates.find(t => t.name.toLowerCase() === params.name.toLowerCase())
      },
    })
  }

  @StartActiveSpan()
  searchPermissionTemplates(params: SearchPermissionTemplatesParams) {
    return this.http.fetch<SearchPermissionTemplatesResponse>('permissions/search_templates', { query: params }).then(res => res.data!)
  }

  @StartActiveSpan()
  async setPermissionDefaultTemplate(params: SetPermissionDefaultTemplateParams) {
    await this.http.fetch('permissions/set_default_template', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionProjectCreatorToTemplate(params: AddPermissionProjectCreatorToTemplateParams) {
    await this.http.fetch('permissions/add_project_creator_to_template', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionGroupToTemplate(params: AddPermissionGroupToTemplateParams) {
    await this.http.fetch('permissions/add_group_to_template', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionGroup(params: AddPermissionGroupParams) {
    await this.http.fetch('permissions/add_group', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionUser(params: AddPermissionUserParams) {
    await this.http.fetch('permissions/add_user', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async* searchProjectPermissionGroups(params: SearchProjectPermissionsParams): AsyncGenerator<SonarqubePermissionBinding> {
    yield* this.paginate(async (page, pageSize) => {
      const res = await this.http.fetch<SearchProjectPermissionGroupsResponse>('permissions/groups', { query: { ...params, p: page, ps: pageSize } })
      return res.data!.groups
    })
  }

  @StartActiveSpan()
  async* searchProjectPermissionUsers(params: SearchProjectPermissionsParams): AsyncGenerator<SonarqubePermissionBinding> {
    yield* this.paginate(async (page, pageSize) => {
      const res = await this.http.fetch<SearchProjectPermissionUsersResponse>('permissions/users', { query: { ...params, p: page, ps: pageSize } })
      return res.data!.users
    })
  }

  @StartActiveSpan()
  async* searchUsers(params: SearchUsersParams): AsyncGenerator<SonarqubeUser> {
    yield* this.paginate(async (page, pageSize) => {
      const res = await this.http.fetch<SearchUsersResponse>('v2/users-management/users', { query: { ...params, page, pageSize } })
      return res.data!.users
    })
  }

  @StartActiveSpan()
  async ensureUser(params: CreateUserParams): Promise<SonarqubeUser | undefined> {
    return ensure<SonarqubeUser | undefined>({
      create: async () => {
        await this.http.fetch('v2/users-management/users', { method: 'POST', body: params })
        return undefined
      },
      reload: async () => {
        for await (const user of this.searchUsers({ q: params.login })) {
          if (user.login === params.login) return user
        }
        return undefined
      },
    })
  }

  @StartActiveSpan()
  async updateUser(userId: string, params: UpdateUserParams) {
    await this.http.fetch(`v2/users-management/users/${userId}`, {
      method: 'PATCH',
      body: params,
      headers: { 'Content-Type': 'application/merge-patch+json' },
    })
  }

  @StartActiveSpan()
  async updateUserPassword(login: string, password: string) {
    await this.http.fetch('users/change_password', { method: 'POST', query: { login, password } })
  }

  @StartActiveSpan()
  async deactivateUser(userId: string, params: DeactivateUserParams = {}) {
    await this.http.fetch(`v2/users-management/users/${userId}`, {
      method: 'DELETE',
      query: { anonymize: params.anonymize ?? true },
    })
  }

  @StartActiveSpan()
  async revokeUserToken(params: RevokeUserTokenParams) {
    await this.http.fetch('user_tokens/revoke', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  generateUserToken(params: GenerateUserTokenParams) {
    return this.http.fetch<SonarqubeGeneratedToken>('user_tokens/generate', { method: 'POST', query: params }).then(res => res.data!)
  }

  @StartActiveSpan()
  async* searchProject(params: SearchProjectParams): AsyncGenerator<SonarqubeProject> {
    yield* this.paginate(async (page, pageSize) => {
      const res = await this.http.fetch<SearchProjectResponse>('projects/search', { query: { ...params, p: page, ps: pageSize } })
      return res.data!.components
    })
  }

  @StartActiveSpan()
  async ensureProject(params: CreateProjectParams): Promise<void> {
    await ensure<SonarqubeProject | undefined>({
      create: async () => {
        await this.http.fetch('projects/create', { method: 'POST', query: params })
        return undefined
      },
      reload: async () => {
        for await (const project of this.searchProject({ q: params.project })) {
          if (project.key === params.project) return project
        }
        return undefined
      },
    })
  }

  @StartActiveSpan()
  async deleteProject(params: DeleteProjectParams) {
    try {
      await this.http.fetch('projects/delete', { method: 'POST', query: params })
    } catch (error) {
      // Deletion must be idempotent: concurrent reconciliations of the same
      // project (hook replay, admin resync) both list the orphan, the first
      // delete wins and the second receives a 404 — not a real failure.
      if (error instanceof SonarqubeError && error.status === HttpStatus.NOT_FOUND) {
        this.logger.warn(`SonarQube project already absent, skipping deletion (project=${params.project})`)
        return
      }
      throw error
    }
  }

  @StartActiveSpan()
  async deleteAuthorizationsGroup(params: DeleteAuthorizationsGroupParams): Promise<void> {
    const { groups } = await this.searchAuthorizationsGroups({ q: params.name })
    const group = groups.find(g => g.name === params.name)
    // Deletion must be idempotent: the project DELETE is replayable after a failed
    // cleanup, and the replay finds the groups already removed by the first pass.
    if (!group) {
      this.logger.warn(`SonarQube group already absent, skipping deletion (name=${params.name})`)
      return
    }
    try {
      await this.http.fetch(`v2/authorizations/groups/${group.id}`, { method: 'DELETE' })
    } catch (error) {
      // A concurrent cleanup (or two roles configured on the same group) can remove
      // the group between the search and this DELETE — the 404 is not a real failure.
      if (error instanceof SonarqubeError && error.status === HttpStatus.NOT_FOUND) {
        this.logger.warn(`SonarQube group already absent, skipping deletion (name=${params.name})`)
        return
      }
      throw error
    }
  }
}
