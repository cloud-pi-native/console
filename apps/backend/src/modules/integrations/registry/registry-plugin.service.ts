import type { ConfigType } from '@nestjs/config'
import type { Cache } from 'cache-manager'
import type { ServiceInfos } from '../../core/plugin/plugin.types'
import type { ProjectWithDetails } from './registry-datastore.service'
import { DISABLED } from '@cpn-console/shared'
import { CACHE_MANAGER } from '@nestjs/cache-manager'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { harborConfigFactory } from '../../../config/harbor.config'
import { hasEntries } from '../../../utils/record.utils'
import { defaultOrNullish, specificallyEnabled } from '../../core/plugin/plugin-config.utils'
import { VaultClientService } from '../vault/vault-client.service'
import { RegistryClientService } from './registry-client.service'
import { RegistryDatastoreService } from './registry-datastore.service'
import { RegistryProjectNotFoundError } from './registry-http-client.service'
import { PLUGIN_NAME, REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT } from './registry.constants'
import { createProjectSlugCacheKey, formatRobotDuration } from './registry.utils'

@Injectable()
export class RegistryPluginService {
  private readonly logger = new Logger(RegistryPluginService.name)

  constructor(
    @Inject(harborConfigFactory.KEY)
    private readonly harborConfig: ConfigType<typeof harborConfigFactory>,
    @Inject(RegistryDatastoreService)
    private readonly datastore: RegistryDatastoreService,
    @Inject(RegistryClientService)
    private readonly registryClient: RegistryClientService,
    @Inject(CACHE_MANAGER)
    private readonly cache: Cache,
    @Inject(VaultClientService) private readonly vault: VaultClientService,
  ) {}

  private async resolveProjectSlug(projectId: string): Promise<string | undefined> {
    const cacheKey = createProjectSlugCacheKey(projectId)
    const cached = await this.cache.get<string | null>(cacheKey)
    if (cached !== undefined) return cached ?? undefined

    const project = await this.datastore.getProject(projectId)
    const slug = project?.slug ?? null
    await this.cache.set(cacheKey, slug, this.harborConfig.projectSlugCacheTtlMs)
    return slug ?? undefined
  }

  private async resolveHarborProjectId(projectSlug: string): Promise<number | undefined> {
    try {
      const harborProject = await this.registryClient.getProjectByName(projectSlug)
      const harborProjectId = Number(harborProject.data?.project_id)
      if (harborProject.status !== 200 || !Number.isFinite(harborProjectId)) {
        return undefined
      }
      this.logger.log(`Successfully resolve harbor project id for project slug ${projectSlug}: ${harborProjectId}`)
      return harborProjectId
    } catch (error) {
      this.logger.error(`Failed to resolve harbor project id for project slug ${projectSlug}: ${error}`)
      return undefined
    }
  }

  private resolveHarborProjectUrl(harborProjectId: number): string {
    return new URL(`harbor/projects/${harborProjectId}/`, this.harborConfig.url).toString()
  }

  private async resolveProjectUrl(projectId: string): Promise<string | undefined> {
    const projectSlug = await this.resolveProjectSlug(projectId)
    if (!projectSlug) {
      return undefined
    }

    const harborProjectId = await this.resolveHarborProjectId(projectSlug)
    if (harborProjectId === undefined) {
      return undefined
    }

    return this.resolveHarborProjectUrl(harborProjectId)
  }

  async infos(projectId: string): Promise<ServiceInfos> {
    const projectUrl = await this.resolveProjectUrl(projectId)
    if (!projectUrl) {
      throw new RegistryProjectNotFoundError('Project not found')
    }
    return { ...this.manifest(), to: () => projectUrl }
  }

  manifest(): ServiceInfos {
    const quotaDescription = '-1 -> illimité, sinon 100MB / 1.2GB (unités : B, KB, MB, GB, TB)), max 1024TB'
    return {
      name: PLUGIN_NAME,
      title: 'Harbor',
      imgSrc: '/img/harbor.svg',
      description: 'Harbor stocke, analyse et distribue vos images de conteneurs',
      config: {
        project: [{
          permissions: {
            admin: { read: false, write: false },
            user: { read: false, write: false },
          },
          key: 'projectId',
          kind: 'text',
          title: 'Num du projet Harbor',
          value: '',
        }, {
          kind: 'switch',
          key: 'publishProjectRobot',
          initialValue: DISABLED,
          title: 'Publication du robot projet',
          description: 'Activer le robot de projet (read-only) et afficher ses identifiants aux utilisateurs',
          permissions: {
            admin: { read: true, write: true },
            user: { read: true, write: false },
          },
          value: DISABLED,
        }, {
          kind: 'text',
          permissions: {
            admin: { read: true, write: true },
            user: { read: true, write: false },
          },
          key: 'quotaHardLimit',
          title: 'Quota',
          value: '',
          description: `Stockage limite (vide utilisation du paramètre global, ${quotaDescription}`,
          placeholder: '',
        }],
        global: [{
          kind: 'switch',
          key: 'publishProjectRobot',
          initialValue: DISABLED,
          title: 'Publication du robot RO aux projets',
          description: 'Définit le comportement en l\'absence de ce paramétrage au niveau projet',
          permissions: {
            admin: { read: true, write: true },
            user: { read: true, write: false },
          },
          value: DISABLED,
        }, {
          kind: 'text',
          permissions: {
            admin: { read: true, write: true },
            user: { read: true, write: false },
          },
          key: 'quotaHardLimit',
          title: 'Quota par défaut',
          value: '-1',
          description: `Stockage limite par projet (${quotaDescription}`,
          placeholder: '-1',
        }],
      },
    } as const satisfies ServiceInfos
  }

  async isProjectRobotEnabled(project: ProjectWithDetails): Promise<boolean | undefined> {
    const robotDefault = await this.datastore.getAdminPluginConfig(PLUGIN_NAME, REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT)
    const robotEnabled = project.plugins?.find(p => p.key === REGISTRY_CONFIG_KEY_PUBLISH_PROJECT_ROBOT)?.value
    return specificallyEnabled(robotEnabled)
      || (defaultOrNullish(robotEnabled) && specificallyEnabled(robotDefault ?? undefined))
  }

  async secrets(projectId: string): Promise<Record<string, string>> {
    const project = await this.datastore.getProject(projectId)
    if (!project) return {}
    const harborUrl = new URL(`${project.slug}/`, this.harborConfig.url)
    const registryBasePath = `${harborUrl.host}${harborUrl.pathname}`
    const robotDurations = {
      'Durée du robot RO': formatRobotDuration(this.harborConfig.robotExpirationRoDays),
      'Durée du robot RW': formatRobotDuration(this.harborConfig.robotExpirationRwDays),
      'Durée du robot projet': formatRobotDuration(this.harborConfig.robotExpirationProjectDays),
    }
    if (!(await this.isProjectRobotEnabled(project))) {
      return { 'Registry base path': registryBasePath, ...robotDurations }
    }
    const robot = await this.vault.readProjectRobotRegistrySecrets(project.slug)
    if (!hasEntries(robot)) {
      return { 'Registry base path': registryBasePath, ...robotDurations, '/!\\': 'Vous n\'avez pas de robot de lecture veuillez reprovisionner' }
    }
    return {
      'Registry base path': registryBasePath,
      ...robotDurations,
      ...robot,
    }
  }
}
