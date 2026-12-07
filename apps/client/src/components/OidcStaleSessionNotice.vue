<script lang="ts" setup>
import { computed } from 'vue'
import { useProjectStore } from '@/stores/project.js'
import { useUserStore } from '@/stores/user.js'

const userStore = useUserStore()
const projectStore = useProjectStore()

// General OIDC parcours (#2852): any role — admin or project — whose OIDC group
// is missing from the current token makes the session stale.
const oidcStale = computed(() => userStore.adminRolesOidcStale || projectStore.myProjectRolesOidcStale)

async function refreshSession() {
  await userStore.refreshSession()
}
</script>

<template>
  <DsfrNotice
    v-if="userStore.isLoggedIn && oidcStale"
    data-testid="oidc-stale-notice"
    class="mb-2"
    title="Vos groupes ou rôles ont été mis à jour : actualisez votre session pour les prendre en compte."
    type="info"
  >
    <template #default>
      <p data-testid="oidc-stale-notice-text">
        Après une mise à jour de vos groupes ou rôles côté service d'authentification,
        votre session conserve les anciens droits jusqu'à la prochaine connexion.
        Actualisez votre session pour appliquer les nouveaux rôles immédiatement.
      </p>
      <DsfrButton
        data-testid="oidc-stale-refresh"
        label="Actualiser ma session"
        secondary
        @click="refreshSession()"
      />
    </template>
  </DsfrNotice>
</template>
