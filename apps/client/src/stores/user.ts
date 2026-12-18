import type { AdminRole, User, UserProfile } from '@cpn-console/shared'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { apiClient, extractData } from '@/api/xhr-client.js'
import { getKeycloak, getUserProfile, keycloakLogin, keycloakLogout } from '@/utils/keycloak/keycloak.js'
import { useAdminRoleStore } from './admin-role.js'
import { useSystemSettingsStore } from './system-settings.js'

export const useUserStore = defineStore('user', () => {
  const adminRoleStore = useAdminRoleStore()
  const systemSettingsStore = useSystemSettingsStore()
  const isLoggedIn = ref<boolean>()
  const userProfile = ref<UserProfile>()
  const apiAuthInfos = ref<User>()

  const myAdminRoles = computed<AdminRole[]>(() => adminRoleStore.roles?.filter(adminRole => apiAuthInfos.value?.adminRoleIds?.includes(adminRole.id)) ?? [])

  // Roles whose OIDC group is missing from the current token groups: the
  // token only re-issues its claims at login/refresh, so the role takes
  // effect only after a session refresh. Bounded to the roles already
  // carried by `adminRoleIds` (persisted/managed roles): a role deduced
  // from the token's own groups enters `adminRoleIds` only at renewal, so
  // it cannot signal staleness before it — it takes effect at that same
  // renewal by construction.
  const adminRolesOidcStale = computed(() => {
    const groups = getKeycloak().idTokenParsed?.groups ?? []
    return myAdminRoles.value.some(adminRole => adminRole.oidcGroup && !groups.includes(adminRole.oidcGroup))
  })

  const adminPerms = computed(() => {
    if (!apiAuthInfos.value) return null
    const globalRoles = adminRoleStore.roles?.filter(role => role.type === 'global') ?? []
    const globalPerms = globalRoles.reduce((acc, role) => acc | BigInt(role.permissions), 0n)
    const adminPerms = myAdminRoles.value.reduce((acc, role) => acc | BigInt(role.permissions), 0n)
    return globalPerms | adminPerms
  })

  const setUserProfile = async () => {
    userProfile.value = getUserProfile()
    await systemSettingsStore.listSystemSettings().catch(() => undefined)
    await apiClient.Users.auth()
      .then((res: any) => apiAuthInfos.value = extractData(res, 200))
  }

  const setIsLoggedIn = async () => {
    const keycloak = getKeycloak()
    if (keycloak.authenticated !== isLoggedIn.value) {
      isLoggedIn.value = keycloak.authenticated
      if (isLoggedIn.value) {
        await setUserProfile()
      }
    }
  }

  const login = () => keycloakLogin()

  const logout = () => keycloakLogout()

  const refreshSession = async () => {
    const keycloak = getKeycloak()
    try {
      await keycloak.updateToken(-1)
    } catch {
      // Session already ended: leave the failure to the caller's snackbar or
      // the login redirect in extractData.
      return
    }
    await setUserProfile()
  }

  return {
    isLoggedIn,
    setIsLoggedIn,
    userProfile,
    apiAuthInfos,
    adminRolesOidcStale,
    myAdminRoles,
    adminPerms,
    setUserProfile,
    refreshSession,
    login,
    logout,
  }
})
