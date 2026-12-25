import Keycloak from 'keycloak-js'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { apiClient } from '../api/xhr-client.js'
import { useAdminRoleStore } from '../stores/admin-role.js'
import { useProjectStore } from '../stores/project.js'
import { useUserStore } from '../stores/user.js'
import OidcStaleSessionNotice from './OidcStaleSessionNotice.vue'

const authMock = vi.spyOn(apiClient.Users, 'auth')
authMock.mockResolvedValue(Promise.resolve({ status: 200, body: { adminRoleIds: ['role-1', 'role-2'] } }))

const keycloakMocks = vi.hoisted(() => ({ groupsOnRefresh: ['/just-provisioned'] as string[] }))

vi.mock('keycloak-js', () => {
  const KeycloakMock = vi.fn()
  KeycloakMock.prototype.authenticated = true
  KeycloakMock.prototype.idTokenParsed = {
    email: 'michel.michel@test.com',
    sub: 'userId',
    given_name: 'Michel',
    family_name: 'MICHEL',
    groups: ['/admin'],
  }
  KeycloakMock.prototype.updateToken = vi.fn(async function (this: any) {
    this.idTokenParsed.groups = [...this.idTokenParsed.groups, ...keycloakMocks.groupsOnRefresh]
  })
  KeycloakMock.prototype.login = vi.fn()
  KeycloakMock.prototype.logout = vi.fn()
  return { default: KeycloakMock }
})

beforeEach(() => {
  keycloakMocks.groupsOnRefresh = ['/just-provisioned']
  ;(Keycloak as any).prototype.idTokenParsed.groups = ['/admin']
})

const apps: ReturnType<typeof createApp>[] = []
const containers: HTMLElement[] = []

afterEach(() => {
  apps.forEach(app => app.unmount())
  containers.forEach(container => container.remove())
  apps.length = 0
  containers.length = 0
})

async function mountNotice() {
  setActivePinia(createPinia())
  const userStore = useUserStore()
  await userStore.setIsLoggedIn()
  const container = document.createElement('div')
  document.body.append(container)
  const app = createApp({ render: () => h(OidcStaleSessionNotice) })
  app.mount(container)
  apps.push(app)
  containers.push(container)
  return { userStore, adminRoleStore: useAdminRoleStore(), container }
}

describe('oidcStaleSessionNotice', () => {
  it('renders nothing when the token carries every role group', async () => {
    const { userStore, adminRoleStore, container } = await mountNotice()
    userStore.apiAuthInfos = { adminRoleIds: ['role-1'] } as any
    adminRoleStore.roles = [{ id: 'role-1', oidcGroup: '/admin' }] as any

    await vi.dynamicImportSettled()
    expect(container.querySelector('[data-testid="oidc-stale-notice"]')).toBeNull()
  })

  it('renders the invitation and refreshes the session on click', async () => {
    const { userStore, adminRoleStore, container } = await mountNotice()
    userStore.apiAuthInfos = { adminRoleIds: ['role-1', 'role-2'] } as any
    adminRoleStore.roles = [
      { id: 'role-1', oidcGroup: '/admin' },
      { id: 'role-2', oidcGroup: '/just-provisioned' },
    ] as any

    await vi.dynamicImportSettled()
    const notice = container.querySelector('[data-testid="oidc-stale-notice"]')
    expect(notice).not.toBeNull()

    const button = container.querySelector<HTMLButtonElement>('[data-testid="oidc-stale-refresh"]')
    expect(button).not.toBeNull()
    button!.click()

    const keycloak = new Keycloak()
    expect(keycloak.updateToken).toHaveBeenCalledWith(-1)

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="oidc-stale-notice"]')).toBeNull()
    })
  })

  it('renders the invitation when a project role group is missing from the token, and hides it after refresh (#2852)', async () => {
    const { userStore, adminRoleStore, container } = await mountNotice()
    userStore.apiAuthInfos = { adminRoleIds: [] } as any
    adminRoleStore.roles = []
    const projectStore = useProjectStore()
    projectStore.projectsBySlug = {
      'my-proj': {
        slug: 'my-proj',
        status: 'active',
        ownerId: 'owner-id',
        members: [{ userId: 'userId', firstName: 'Michel', lastName: 'MICHEL', email: 'michel.michel@test.com', roleIds: ['proj-role-1'] }],
        roles: [{ id: 'proj-role-1', name: 'Développeur', permissions: '2', position: 1, projectId: 'proj-id', oidcGroup: '/my-proj/dev' }],
      } as any,
    }

    await vi.dynamicImportSettled()
    expect(container.querySelector('[data-testid="oidc-stale-notice"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="oidc-stale-notice-text"]')?.textContent).toContain('service d\'authentification')

    keycloakMocks.groupsOnRefresh = ['/my-proj/dev']
    container.querySelector<HTMLButtonElement>('[data-testid="oidc-stale-refresh"]')!.click()

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="oidc-stale-notice"]')).toBeNull()
    })
  })
})
