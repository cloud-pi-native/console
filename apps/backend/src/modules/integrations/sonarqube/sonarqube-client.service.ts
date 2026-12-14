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
import z from 'zod'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { SonarqubeError, SonarqubeHttpClientService } from './sonarqube-http-client.service'
import { SONARQUBE_MAX_PAGES, SONARQUBE_PAGE_SIZE } from './sonarqube.constants'
import { ensure } from './sonarqube.utils'

export const sonarqubePagingSchema = z.object({
  pageIndex: z.number(),
  pageSize: z.number(),
  total: z.number(),
}).passthrough()
export type SonarqubePaging = z.infer<typeof sonarqubePagingSchema>

export const sonarqubeGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  membersCount: z.number(),
  default: z.boolean(),
}).passthrough()
export type SonarqubeGroup = z.infer<typeof sonarqubeGroupSchema>

export const sonarqubeUserSchema = z.object({
  login: z.string(),
  name: z.string(),
  active: z.boolean(),
  email: z.string().optional(),
  // SonarQube 24.12 omits `groups` when the user has none and fills the
  // external identity fields only for externally managed accounts, so they
  // cannot be required or a valid user rejects the whole page.
  groups: z.array(z.string()).optional(),
  tokensCount: z.number(),
  local: z.boolean(),
  externalIdentity: z.string().optional(),
  externalProvider: z.string().optional(),
  managed: z.boolean(),
}).passthrough()
export type SonarqubeUser = z.infer<typeof sonarqubeUserSchema>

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

export const sonarqubeProjectSchema = z.object({
  key: z.string(),
  name: z.string(),
  qualifier: z.string(),
  visibility: z.enum(['private', 'public']),
  lastAnalysisDate: z.string().optional(),
  revision: z.string().optional(),
}).passthrough()
export type SonarqubeProject = z.infer<typeof sonarqubeProjectSchema>

export interface SonarqubeProjectResult {
  projectSlug: string
  repository: string
  key: string
}

export const sonarqubeGeneratedTokenSchema = z.object({
  token: z.string(),
  login: z.string(),
  name: z.string(),
}).passthrough()
export type SonarqubeGeneratedToken = z.infer<typeof sonarqubeGeneratedTokenSchema>

type BaseParams = Record<string, string | number | boolean | undefined>

export interface SearchUserGroupParams extends BaseParams {
  q?: string
  p?: number
  ps?: number
}

export interface CreateUserGroupParams extends BaseParams {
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
  p?: number
  ps?: number
}

export interface CreateUserParams extends BaseParams {
  email: string
  local: string
  login: string
  name: string
  password: string
}

export interface UpdateUserParams extends BaseParams {
  login: string
  password?: string
  email?: string
}

export interface DeactivateUserParams extends BaseParams {
  login: string
  anonymize: boolean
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
  p?: number
  ps?: number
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

export const searchUserGroupResponseSchema = z.object({
  paging: sonarqubePagingSchema,
  groups: z.array(sonarqubeGroupSchema),
}).passthrough()
export type SearchUserGroupResponse = z.infer<typeof searchUserGroupResponseSchema>

export const sonarqubePermissionTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
}).passthrough()
export type SonarqubePermissionTemplate = z.infer<typeof sonarqubePermissionTemplateSchema>

export const searchPermissionTemplatesResponseSchema = z.object({
  permissionTemplates: z.array(sonarqubePermissionTemplateSchema),
}).passthrough()
export type SearchPermissionTemplatesResponse = z.infer<typeof searchPermissionTemplatesResponseSchema>

export const searchUsersResponseSchema = z.object({
  paging: sonarqubePagingSchema,
  users: z.array(sonarqubeUserSchema),
}).passthrough()
export type SearchUsersResponse = z.infer<typeof searchUsersResponseSchema>

export const searchProjectResponseSchema = z.object({
  paging: sonarqubePagingSchema,
  components: z.array(sonarqubeProjectSchema),
}).passthrough()
export type SearchProjectResponse = z.infer<typeof searchProjectResponseSchema>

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
  searchUserGroup(params: SearchUserGroupParams) {
    return this.http.fetch('user_groups/search', searchUserGroupResponseSchema, { query: params }).then(res => res.data!)
  }

  @StartActiveSpan()
  async ensureUserGroup(params: CreateUserGroupParams): Promise<void> {
    await ensure<SonarqubeGroup | undefined>({
      create: async () => {
        await this.http.send('user_groups/create', { method: 'POST', query: params })
        return undefined
      },
      reload: async () => {
        const { groups } = await this.searchUserGroup({ q: params.name })
        return groups.find(g => g.name === params.name)
      },
    })
  }

  @StartActiveSpan()
  async ensurePermissionTemplate(params: CreatePermissionTemplateParams): Promise<void> {
    await ensure<SonarqubePermissionTemplate | undefined>({
      create: async () => {
        await this.http.send('permissions/create_template', { method: 'POST', query: params })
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
    return this.http.fetch('permissions/search_templates', searchPermissionTemplatesResponseSchema, { query: params }).then(res => res.data!)
  }

  @StartActiveSpan()
  async setPermissionDefaultTemplate(params: SetPermissionDefaultTemplateParams) {
    await this.http.send('permissions/set_default_template', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionProjectCreatorToTemplate(params: AddPermissionProjectCreatorToTemplateParams) {
    await this.http.send('permissions/add_project_creator_to_template', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionGroupToTemplate(params: AddPermissionGroupToTemplateParams) {
    await this.http.send('permissions/add_group_to_template', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionGroup(params: AddPermissionGroupParams) {
    await this.http.send('permissions/add_group', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async addPermissionUser(params: AddPermissionUserParams) {
    await this.http.send('permissions/add_user', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async* searchUsers(params: SearchUsersParams): AsyncGenerator<SonarqubeUser> {
    yield* this.paginate(async (page, pageSize) => {
      const res = await this.http.fetch('users/search', searchUsersResponseSchema, { query: { ...params, p: page, ps: pageSize } })
      return res.data!.users
    })
  }

  @StartActiveSpan()
  async ensureUser(params: CreateUserParams): Promise<SonarqubeUser | undefined> {
    return ensure<SonarqubeUser | undefined>({
      create: async () => {
        await this.http.send('users/create', { method: 'POST', query: params })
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
  async updateUser(params: UpdateUserParams) {
    await this.http.send('users/update', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async deactivateUser(params: DeactivateUserParams) {
    await this.http.send('users/deactivate', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  async revokeUserToken(params: RevokeUserTokenParams) {
    await this.http.send('user_tokens/revoke', { method: 'POST', query: params })
  }

  @StartActiveSpan()
  generateUserToken(params: GenerateUserTokenParams) {
    return this.http.fetch('user_tokens/generate', sonarqubeGeneratedTokenSchema, { method: 'POST', query: params }).then(res => res.data!)
  }

  @StartActiveSpan()
  async* searchProject(params: SearchProjectParams): AsyncGenerator<SonarqubeProject> {
    yield* this.paginate(async (page, pageSize) => {
      const res = await this.http.fetch('projects/search', searchProjectResponseSchema, { query: { ...params, p: page, ps: pageSize } })
      return res.data!.components
    })
  }

  @StartActiveSpan()
  async ensureProject(params: CreateProjectParams): Promise<void> {
    await ensure<SonarqubeProject | undefined>({
      create: async () => {
        await this.http.send('projects/create', { method: 'POST', query: params })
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
      await this.http.send('projects/delete', { method: 'POST', query: params })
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
}
