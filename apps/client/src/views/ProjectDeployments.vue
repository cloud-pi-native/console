<script lang="ts" setup>
import type { Cluster, Deployment, Environment, Repo, Stage, Zone } from '@cpn-console/shared'
import type { Project } from '@/utils/project-utils.js'
import type { DeploymentDraft, DeploymentSourceDraft } from '@/utils/deployment-draft'
import { AdminAuthorized, ProjectAuthorized } from '@cpn-console/shared'
import { CreateDeploymentBodySchema, DeploymentSchema, longestDeploymentName, UpdateDeploymentBodySchema } from '@cpn-console/shared'
import { useSnackbarStore } from '@/stores/snackbar'
import { useUserStore } from '@/stores/user'
import { toDeploymentDraft } from '@/utils/deployment-draft'
import { scrollToFirstError } from '@/utils/func'
import router from '@/router/index.js'

const props = defineProps<{
  project: Project
  asProfile: 'user' | 'admin'
  environments: (Environment & { cluster?: Cluster, zone?: Zone, stage?: Stage })[]
  repositories: (Repo & { source: string })[]
}>()

const snackbarStore = useSnackbarStore()
const userStore = useUserStore()

// State for deployments
const deployments = ref<Deployment[]>([])
const isLoading = ref(false)
const searchQuery = ref('')
const selectedGroup = ref<string | null>(null)
const isFormOpen = ref(false)
const selectedDeployment = ref<Deployment | null>(null)

// Computed properties
const repoOptions = computed(() => props.repositories.map(repo => ({
  text: repo.internalRepoName,
  value: repo.id,
})))

const environmentsWithStage = computed(() => props.environments.map(env => {
  const stage = props.environments.find(e => e.id === env.id)?.stage
  return {
    ...env,
    stage,
  }
}))

const options = computed(() => props.environments.map(env => ({
  hint: env.stage?.name,
  label: env.name,
  value: env.id,
  class: 'fr-p-0',
})))

const canManageDeploy = computed(() => (!props.project.locked && props.asProfile === 'user' && ProjectAuthorized.ManageDeployments({ projectPermissions: props.project.myPerms }))
  || (props.asProfile === 'admin' && AdminAuthorized.Manage(userStore.adminPerms)))

const canListDeploy = computed(() => props.asProfile === 'admin' || ProjectAuthorized.ListDeployments({ projectPermissions: props.project.myPerms }))

// Group deployments by their group field, or use a default grouping
const groupedDeployments = computed(() => {
  const groups = new Map<string, Deployment[]>()
  
  deployments.value.forEach(deployment => {
    const groupName = deployment.group || 'Non classés'
    if (!groups.has(groupName)) {
      groups.set(groupName, [])
    }
    groups.get(groupName)!.push(deployment)
  })
  
  return groups
})

// Filter deployments based on search query
const filteredGroups = computed(() => {
  const query = searchQuery.value.toLowerCase()
  const groups = new Map<string, Deployment[]>()
  
  groupedDeployments.value.forEach((deps, groupName) => {
    const filteredDeps = deps.filter(deployment => 
      deployment.name.toLowerCase().includes(query) ||
      deployment.environment?.name?.toLowerCase().includes(query) ||
      deployment.deploymentSources.some(source => 
        source.repository.internalRepoName.toLowerCase().includes(query)
      )
    )
    if (filteredDeps.length > 0) {
      groups.set(groupName, filteredDeps)
    }
  })
  
  return groups
})

// Form state
const deployment = ref<DeploymentDraft>(toDeploymentDraft())
const formContainer = ref<HTMLDivElement | null>(null)
const isDirty = ref(false)

const isNew = computed(() => !deployment.value.id)

const nameErrorMessage = computed(() => {
  if (!deployment.value.name && !isDirty.value) return undefined
  if (DeploymentSchema.pick({ name: true }).safeParse({ name: deployment.value.name }).success) return undefined
  return `Le nom du déploiement est requis et ne doit pas contenir d'espace, doit être unique pour le projet et le cluster sélectionnés, être en minuscules et faire plus de 2 et moins de ${longestDeploymentName} caractères.`
})

const environmentErrorMessage = computed(() => {
  if (!deployment.value.environmentId && !isDirty.value) return undefined
  if (DeploymentSchema.pick({ environmentId: true }).safeParse({ environmentId: deployment.value.environmentId }).success) return undefined
  return `L'environnement est requis`
})

const deploymentSourcesModel = computed({
  get: () => deployment.value?.deploymentSources ?? [],
  set: (value: DeploymentSourceDraft[]) =>
    deployment.value = { ...deployment.value, deploymentSources: value },
})

// Load deployments
async function loadDeployments() {
  isLoading.value = true
  try {
    deployments.value = await props.project.Deployments.list()
  } catch (error) {
    snackbarStore.setMessage('Erreur lors du chargement des déploiements', 'error')
  } finally {
    isLoading.value = false
  }
}

// Form functions
function toDraft(source?: Deployment | null): DeploymentDraft {
  if (!source) return { projectId: props.project.id, autosync: true }
  return toDeploymentDraft(source)
}

function openForm(deployment?: Deployment | null) {
  if (!deployment && (props.environments.length === 0 || props.repositories.length === 0)) {
    snackbarStore.setMessage('Pour créer un déploiement, vous devez d\'abord créer un environnement et un dépôt.', 'error')
    return
  }
  selectedDeployment.value = deployment || null
  deployment.value = toDraft(deployment)
  isFormOpen.value = true
}

function closeForm() {
  isDirty.value = false
  deployment.value = { projectId: props.project.id, autosync: true }
  selectedDeployment.value = null
  isFormOpen.value = false
}

function upsertDeployment() {
  if (isLoading.value) return

  const id = deployment.value.id
  const body = id
    ? UpdateDeploymentBodySchema.safeParse(deployment.value)
    : CreateDeploymentBodySchema.safeParse(deployment.value)

  if (!body.success) {
    isDirty.value = true
    scrollToFirstError(formContainer)
    return
  }

  const request = id
    ? props.project.Deployments.update(id, body.data)
    : props.project.Deployments.create(body.data)

  isLoading.value = true
  request
    .then(() => {
      closeForm()
      loadDeployments()
      snackbarStore.setMessage('Déploiement enregistré, opérations en cours en arrière-plan...')
    })
    .catch((error: string) => snackbarStore.setMessage(error, 'error'))
    .finally(() => isLoading.value = false)
}

function deleteDeployment() {
  if (isLoading.value || !deployment.value.id) return

  isLoading.value = true
  props.project.Deployments.delete(deployment.value.id)
    .then(() => {
      closeForm()
      loadDeployments()
      snackbarStore.setMessage('Suppression du déploiement enregistrée, opérations en cours en arrière-plan...')
    })
    .catch(error => snackbarStore.setMessage(error, 'error'))
    .finally(() => isLoading.value = false)
}

// Watch for changes
watch([() => props.project.id], () => {
  loadDeployments()
}, { immediate: true })

watch([() => props.environments.length, () => props.repositories.length], () => {
  if (isFormOpen.value && props.environments.length === 0) {
    closeForm()
  }
})

// Toggle group expansion
const expandedGroups = ref<Set<string>>(new Set())

function toggleGroup(groupName: string) {
  const newSet = new Set(expandedGroups.value)
  if (newSet.has(groupName)) {
    newSet.delete(groupName)
  } else {
    newSet.add(groupName)
  }
  expandedGroups.value = newSet
}

function isGroupExpanded(groupName: string) {
  return expandedGroups.value.has(groupName)
}

// Select a group to filter
function selectGroup(groupName: string | null) {
  selectedGroup.value = groupName
}

// Filter by selected group
const deploymentsBySelectedGroup = computed(() => {
  if (!selectedGroup.value) {
    return deployments.value
  }
  return deployments.value.filter(d => d.group === selectedGroup.value || (selectedGroup.value === 'Non classés' && !d.group))
})

// Get all unique group names
const allGroups = computed(() => {
  const groups = new Set<string>()
  deployments.value.forEach(d => {
    if (d.group) {
      groups.add(d.group)
    }
  })
  return Array.from(groups).sort()
})
</script>

<template>
  <div class="w-full">
    <!-- Header -->
    <div class="w-full flex justify-between items-start fr-mb-4v">
      <div>
        <h1 class="fr-h1 fr-mb-0">
          Déploiements
        </h1>
        <p class="fr-text--sm fr-text-mention--grey">
          Organisez et gérez vos déploiements par groupes pour une meilleure visibilité.
        </p>
      </div>
      <DsfrButton
        v-if="canManageDeploy"
        label="Ajouter un déploiement"
        primary
        title="Ajouter un déploiement"
        icon="ri:add-line"
        @click="() => openForm()"
      />
    </div>

    <!-- Search and filter -->
    <div class="flex gap-4 fr-mb-4v">
      <DsfrInputGroup
        v-model="searchQuery"
        label="Rechercher"
        placeholder="Rechercher un déploiement..."
        label-visible
        class="flex-1"
      >
        <template #hint>
          La recherche porte sur tous les groupes, même ceux qui sont repliés.
        </template>
      </DsfrInputGroup>
      
      <DsfrSelect
        v-model="selectedGroup"
        label="Filtrer par groupe"
        label-visible
        class="min-w-xs"
        :options="[
          { label: 'Tous les groupes', value: null },
          ...allGroups.map(g => ({ label: g, value: g })),
          { label: 'Non classés', value: 'Non classés' }
        ]"
        @update:model-value="selectGroup"
      />
    </div>

    <!-- Loading state -->
    <div v-if="isLoading && deployments.length === 0" class="fr-p-4v text-center">
      <v-icon name="ri:refresh-line" animation="spin" class="fr-mr-2v" />
      Chargement des déploiements...
    </div>

    <!-- Empty state -->
    <div v-else-if="deployments.length === 0" class="fr-p-4v text-center fr-background-alt--grey fr-p-8v">
      <v-icon name="ri:file-list-3-line" class="text-4xl fr-mb-2v" />
      <h3 class="fr-h3 fr-mb-2v">Aucun déploiement</h3>
      <p class="fr-text--sm fr-text-mention--grey fr-mb-4v">
        Commencez par créer votre premier déploiement pour organiser votre projet.
      </p>
      <DsfrButton
        v-if="canManageDeploy"
        label="Créer un déploiement"
        primary
        @click="() => openForm()"
      />
    </div>

    <!-- Deployment groups -->
    <div v-else class="space-y-4">
      <div
        v-for="[groupName, groupDeployments] in filteredGroups"
        :key="groupName"
        class="fr-card"
      >
        <div
          class="fr-card__header flex justify-between items-center cursor-pointer"
          @click="() => toggleGroup(groupName)"
        >
          <div class="flex items-center gap-4">
            <v-icon
              :name="isGroupExpanded(groupName) ? 'ri:arrow-down-s-line' : 'ri:arrow-right-s-line'"
              class="transition-transform"
            />
            <h3 class="fr-h3 fr-mb-0">
              {{ groupName }}
            </h3>
            <DsfrBadge
              :label="`${groupDeployments.length} déploiement${groupDeployments.length > 1 ? 's' : ''}`"
              type="info"
              small
              no-icon
            />
          </div>
          <div class="flex items-center gap-2">
            <DsfrButton
              v-if="canManageDeploy"
              label="Ajouter"
              tertiary
              size="sm"
              icon="ri:add-line"
              @click.stop="() => openForm()"
            />
          </div>
        </div>
        
        <div
          v-if="isGroupExpanded(groupName)"
          class="fr-card__body fr-p-0"
        >
          <div class="divide-y divide-gray-200">
            <div
              v-for="deployment in groupDeployments"
              :key="deployment.id"
              class="p-4 hover:fr-background-alt--grey transition-colors"
              @click="() => openForm(deployment)"
            >
              <div class="flex justify-between items-start">
                <div class="flex-1">
                  <div class="flex items-center gap-4">
                    <div class="w-10 h-10 fr-background-alt--blue-france rounded-full flex items-center justify-center flex-shrink-0">
                      <v-icon name="ri:git-merge-line" class="text-blue-france" />
                    </div>
                    <div>
                      <h4 class="fr-h4 fr-mb-0">
                        {{ deployment.name }}
                      </h4>
                      <p class="fr-text--sm fr-text-mention--grey fr-mb-0">
                        Environnement: {{ deployment.environment?.name }}
                        <template v-if="deployment.environment?.stage?.name">
                          • {{ deployment.environment.stage.name }}
                        </template>
                      </p>
                    </div>
                  </div>
                  
                  <div class="fr-mt-2v">
                    <div class="flex flex-wrap items-center gap-2">
                      <div
                        v-for="source in deployment.deploymentSources"
                        :key="source.id"
                        class="px-2 py-1 shadow fr-background-alt--grey flex items-center gap-2 fr-text--sm"
                      >
                        <v-icon name="ri:git-repository-line" class="flex-shrink-0" />
                        {{ source.repository.internalRepoName }}
                        <span class="text-xs fr-m-0 fr-text-mention--grey font-mono leading-none">
                          {{ source.targetRevision || 'HEAD' }}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                
                <div class="flex items-center gap-2 flex-shrink-0">
                  <DsfrBadge
                    v-if="deployment.autosync"
                    label="Auto-sync"
                    type="success"
                    small
                    no-icon
                  />
                  <v-icon name="ri:arrow-right-line" class="fr-text-mention--grey" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Deployment Form Modal (full page style) -->
    <DsfrModal
      v-model:opened="isFormOpen"
      :title="selectedDeployment ? 'Modifier le déploiement' : 'Ajouter un déploiement'"
      :is-alert="true"
      size="lg"
      @close="closeForm"
    >
      <div ref="formContainer" class="w-full max-w-4xl">
        <div class="w-full">
          <DsfrInputGroup
            v-model="deployment.name"
            label="Nom du déploiement"
            class="fr-mb-2v"
            label-visible
            :required="true"
            :error-message="nameErrorMessage"
            placeholder="deploy0"
            :disabled="!canManageDeploy"
            :hint="`Ne doit pas contenir d'espace ni de trait d'union, doit être unique pour le projet et le cluster sélectionnés, être en minuscules et faire plus de 2 et moins de ${longestDeploymentName} caractères.`"
          />
        </div>

        <div class="w-full fr-mb-4v">
          <DsfrInputGroup
            v-model="deployment.group"
            label="Groupe"
            class="fr-mb-2v"
            label-visible
            placeholder="stream-1, équipe-A, production, etc."
            hint="Nom du groupe pour organiser les déploiements. Laisser vide pour être classé dans 'Non classés'."
            :disabled="!canManageDeploy"
          />
        </div>

        <h6 class="fr-mb-0">
          Environnement cible
        </h6>
        <p class="fr-text--sm fr-text-mention--grey fr-mb-0">
          Un déploiement est lié à exactement 1 environnement
        </p>
        <DsfrRadioButtonSet
          v-model="deployment.environmentId"
          :options="options"
          :rich="true"
          :required="true"
          :disabled="!canManageDeploy"
          :error-message="environmentErrorMessage"
          class="fr-mb-4v"
        />

        <h6 class="fr-mb-0">
          Dépôts à inclure
        </h6>
        <DeploymentRepoSelect
          v-model="deploymentSourcesModel"
          :is-dirty
          :repo-options="repoOptions"
          :disabled="!canManageDeploy"
        />
      </div>
      
      <div class="w-full flex justify-end gap-4 fr-mt-4v">
        <DsfrButton
          v-if="!isNew && canManageDeploy"
          label="Supprimer"
          secondary
          size="md"
          icon="ri:delete-bin-line"
          @click="deleteDeployment"
        />
        <DsfrButton
          v-if="canManageDeploy"
          label="Enregistrer"
          primary
          size="md"
          :icon="isLoading ? { name: 'ri:refresh-line', animation: 'spin' } : undefined"
          :icon-right="isLoading"
          @click="upsertDeployment"
        />
        <DsfrButton
          label="Annuler"
          secondary
          size="md"
          @click="closeForm"
        />
      </div>
    </DsfrModal>
  </div>
</template>
