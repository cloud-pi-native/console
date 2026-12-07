import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { apiClient } from '../api/xhr-client.js'
import { useAdminRoleStore } from '../stores/admin-role.js'
import { useUserStore } from '../stores/user.js'
import OidcStaleSessionNotice from './OidcStaleSessionNotice.vue'

const authMock = vi.spyOn(apiClient.Users, 'auth')
authMock.mockResolvedValue(Promise.resolve({ status: 200, body: { adminRoleIds: ['role-1', 'role-2'] } }))

vi.mock('keycloak-js', () => {
  const Keycloak = vi.fn()
  Keycloak.prototype.authenticated = true
  Keycloak.prototype.idTokenParsed = {
    email: 'michel.michel@test.com',
    sub: 'userId',
    given_name: 'Michel',
    family_name: 'MICHEL',
    groups: ['/admin'],
  }
  Keycloak.prototype.updateToken = vi.fn(async function (this: any) {
    this.idTokenParsed.groups = ['/admin', '/just-provisioned']
  })
  Keycloak.prototype.login = vi.fn()
  Keycloak.prototype.logout = vi.fn()
  return { default: Keycloak }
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

    const keycloakModule = await import('keycloak-js')
    const Keycloak = (keycloakModule as any).default
    const keycloak = new Keycloak()
    expect(keycloak.updateToken).toHaveBeenCalledWith(-1)

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="oidc-stale-notice"]')).toBeNull()
    })
  })
})
