import type { ProjectV2 } from '@cpn-console/shared'
import type { RouteRecordRaw } from 'vue-router'
import { faker } from '@faker-js/faker'
import { beforeEach, describe, expect, it } from 'vitest'
import { useProjectStore } from '@/stores/project.js'
import { useSystemSettingsStore } from '@/stores/system-settings.js'
import { useUserStore } from '@/stores/user.js'
import { createAppRouter, detectProjectslug, routes } from './index.js'

function flattenRoutes(records: readonly RouteRecordRaw[]): RouteRecordRaw[] {
  return records.flatMap(record => [
    record,
    ...(record.children ? flattenRoutes(record.children) : []),
  ])
}

describe('router index', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  describe('detect project slug helper', () => {
    let projectStore: ReturnType<typeof useProjectStore>
    let slug: string
    let uuid: string

    beforeEach(() => {
      projectStore = useProjectStore()
      slug = faker.lorem.slug()
      uuid = faker.string.uuid()
      const recent = faker.date.recent()
      const ownerId = faker.string.uuid()
      const project: ProjectV2 = {
        id: uuid,
        clusterIds: [],
        description: '',
        everyonePerms: '0',
        name: slug,
        slug,
        locked: false,
        owner: {
          type: 'human',
          id: ownerId,
          firstName: faker.person.firstName(),
          lastName: faker.person.lastName(),
          email: faker.internet.email(),
          createdAt: recent.toString(),
          updatedAt: recent.toString(),
          lastLogin: recent.toString(),
        },
        ownerId,
        roles: [],
        members: [],
        createdAt: recent.toString(),
        updatedAt: recent.toString(),
        limitless: false,
        hprodCpu: faker.number.int({ min: 0, max: 1000 }),
        hprodGpu: faker.number.int({ min: 0, max: 1000 }),
        hprodMemory: faker.number.int({ min: 0, max: 1000 }),
        prodCpu: faker.number.int({ min: 0, max: 1000 }),
        prodGpu: faker.number.int({ min: 0, max: 1000 }),
        prodMemory: faker.number.int({ min: 0, max: 1000 }),
        status: 'created',
        lastSuccessProvisionningVersion: null,
      }
      projectStore.updateStore([project])
    })

    it('it should return project\'slug with uuid passed', () => {
      const slugFound = detectProjectslug({
        params: {
          slug: uuid,
        },
      })
      expect(slugFound).toEqual(slug)
    })

    it('it should return project\'slug with slug passed', () => {
      const slugFound = detectProjectslug({
        params: {
          slug,
        },
      })
      expect(slugFound).toEqual(slug)
    })
  })

  it('exposes only the active backend Swagger route', () => {
    const documentationRoutes = routes.filter(route => route.path.startsWith('/swagger-ui'))

    expect(documentationRoutes.map(route => route.path)).toEqual(['/swagger-ui-server-nestjs'])
  })

  describe('navigation with real router instance', () => {
    it('renders home and navigates to projects', async () => {
      const router = createAppRouter('')
      const userStore = useUserStore()
      const systemStore = useSystemSettingsStore()

      // Ensure global guard does not redirect to /login
      // by simulating an authenticated user.
      userStore.isLoggedIn = true
      userStore.setIsLoggedIn = async () => {}
      systemStore.listSystemSettings = async () => {}
      router.push('/')
      await router.isReady()

      expect(router.currentRoute.value.name).toEqual('Home')

      await router.push('/projects')
      await router.isReady()

      expect(router.currentRoute.value.matched.some(r => r.name === 'Projects')).toBe(true)
    })
  })

  describe('route metadata', () => {
    it('declares a title for every named route', () => {
      const routesWithoutTitle = flattenRoutes(routes)
        .filter(route => typeof route.name === 'string')
        .filter(route => !route.meta?.title)
        .map(route => route.name)

      expect(routesWithoutTitle).toEqual([])
    })
  })
})
