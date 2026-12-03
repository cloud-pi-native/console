<script lang="ts" setup>
import { useUserStore } from '@/stores/user.js'

const userStore = useUserStore()

async function refreshSession() {
  await userStore.refreshSession()
}
</script>

<template>
  <DsfrNotice
    v-if="userStore.isLoggedIn && userStore.adminRolesOidcStale"
    data-testid="oidc-stale-notice"
    class="mb-2"
    title="Vos rôles ont été mis à jour : actualisez votre session pour les prendre en compte."
    type="info"
  >
    <template #default>
      <DsfrButton
        data-testid="oidc-stale-refresh"
        label="Actualiser ma session"
        secondary
        @click="refreshSession()"
      />
    </template>
  </DsfrNotice>
</template>
