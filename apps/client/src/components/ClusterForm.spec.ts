import type { Kubeconfig } from '@cpn-console/shared'
import { ClusterPrivacy } from '@cpn-console/shared'
import { createPinia } from 'pinia'
import { describe, expect, it, onTestFinished } from 'vitest'
import { createApp } from 'vue'
import { getClusterLabelValidationMessage } from '@/utils/cluster.js'
import ClusterForm from './ClusterForm.vue'

describe('getClusterLabelValidationMessage', () => {
  it('returns the length message for a label longer than 50 characters', () => {
    expect(getClusterLabelValidationMessage('a'.repeat(51))).toBe(
      'Le nom du cluster ne doit pas dépasser 50 caractères',
    )
  })
})

describe('clusterForm stored credentials', () => {
  function renderForm(isNewCluster: boolean, user: Kubeconfig['user'] = {}): HTMLElement {
    const container = document.createElement('div')
    const app = createApp(ClusterForm, {
      isNewCluster,
      cluster: {
        id: '1e4fdb28-f9ea-46d4-ad16-607c7f1aa8b6',
        label: 'cluster1',
        infos: '',
        clusterResources: false,
        privacy: ClusterPrivacy.PUBLIC,
        zoneId: '1e4fdb28-f9ea-46d4-ad16-607c7f1aa8b7',
        stageIds: [],
        projectIds: [],
        cpu: 1,
        gpu: 0,
        memory: 1,
        kubeconfig: { cluster: { tlsServerName: 'k8s.example.com' }, user },
      },
      allProjects: [],
      allStages: [],
      allZones: [],
      associatedEnvironments: [],
    })
    app.use(createPinia())
    app.mount(container)
    onTestFinished(() => app.unmount())
    return container
  }

  it('says that the credentials of an existing cluster are hidden', () => {
    const form = renderForm(false)
    expect(form.querySelector('[data-testid="hidden-credentials-info"]')).not.toBeNull()
    expect(form.querySelector('[data-testid="user-json"]')).toBeNull()
  })

  it.each([
    ['a new cluster', true, {}],
    ['a freshly uploaded kubeconfig', false, { token: 'new' }],
  ])('shows the credentials of %s', (_name, isNewCluster, user) => {
    const form = renderForm(isNewCluster, user)
    expect(form.querySelector('[data-testid="hidden-credentials-info"]')).toBeNull()
    expect(form.querySelector('[data-testid="user-json"]')).not.toBeNull()
  })
})
