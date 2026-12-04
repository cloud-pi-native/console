<script setup lang="ts">
import type { EnvironmentLabelRow } from '@/utils/environment-labels.js'
import { environmentLabelsMaxCount } from '@cpn-console/shared'
import { getLabelRowErrors } from '@/utils/environment-labels.js'

const props = defineProps<{
  disabled: boolean
}>()

const rows = defineModel<EnvironmentLabelRow[]>({ required: true })

const rowErrors = computed(() => getLabelRowErrors(rows.value))
const canAdd = computed(() => !props.disabled && rows.value.length < environmentLabelsMaxCount)

function updateRow(index: number, row: Partial<EnvironmentLabelRow>) {
  rows.value = rows.value.map((current, i) => i === index ? { ...current, ...row } : current)
}

function addRow() {
  rows.value = [...rows.value, { key: '', value: '' }]
}

function removeRow(index: number) {
  rows.value = rows.value.filter((_, i) => i !== index)
}
</script>

<template>
  <div
    class="fr-my-2w"
    data-testid="environmentLabels"
  >
    <h6 class="fr-mb-0 fr-text--sm">
      Labels du namespace
    </h6>
    <p class="fr-text--xs fr-text-mention--grey fr-mb-1w">
      Labels Kubernetes posés sur le namespace de l'environnement ({{ environmentLabelsMaxCount }} maximum).
      Les préfixes kubernetes.io, k8s.io, openshift.io et dso sont réservés.
    </p>
    <p
      v-if="rows.length === 0"
      class="fr-text--xs fr-text-mention--grey fr-mb-0"
    >
      Aucun label.
    </p>
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="flex gap-2 items-start"
      :data-testid="`environmentLabelRow-${index}`"
    >
      <DsfrInputGroup
        :model-value="row.key"
        class="flex-1"
        label-visible
        :label="`Clé du label ${index + 1}`"
        placeholder="example.com/team"
        :error-message="rowErrors[index]?.key"
        :disabled="props.disabled"
        :data-testid="`environmentLabelKeyInput-${index}`"
        @update:model-value="(key: string | number | undefined) => updateRow(index, { key: String(key ?? '') })"
      />
      <DsfrInputGroup
        :model-value="row.value"
        class="flex-1"
        label-visible
        :label="`Valeur du label ${index + 1}`"
        placeholder="alpha"
        :error-message="rowErrors[index]?.value"
        :disabled="props.disabled"
        :data-testid="`environmentLabelValueInput-${index}`"
        @update:model-value="(value: string | number | undefined) => updateRow(index, { value: String(value ?? '') })"
      />
      <DsfrButton
        v-if="!props.disabled"
        type="button"
        class="fr-mt-4w"
        :label="`Supprimer le label ${index + 1}`"
        icon="ri:delete-bin-7-line"
        icon-only
        tertiary
        size="sm"
        :data-testid="`removeEnvironmentLabelBtn-${index}`"
        @click="removeRow(index)"
      />
    </div>
    <DsfrButton
      v-if="canAdd"
      type="button"
      label="Ajouter un label"
      icon="ri:add-line"
      secondary
      size="sm"
      data-testid="addEnvironmentLabelBtn"
      @click="addRow"
    />
  </div>
</template>
