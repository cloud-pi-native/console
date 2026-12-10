import { DsfrSegmentedSet } from '@gouvminint/vue-dsfr'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, h, ref } from 'vue'
import ConfigParam from './ConfigParam.vue'

const apps: ReturnType<typeof createApp>[] = []
const containers: HTMLElement[] = []

afterEach(() => {
  apps.forEach(app => app.unmount())
  containers.forEach(container => container.remove())
  apps.length = 0
  containers.length = 0
})

function mountSwitch(initialValue?: string) {
  const container = document.createElement('div')
  document.body.append(container)
  const app = createApp({
    render: () => h(ConfigParam, {
      options: {
        value: ref('default'),
        description: '',
        name: 'Mon service',
        disabled: false,
        kind: 'switch',
        placeholder: '',
        initialValue,
      },
    }),
  })
  app.component('DsfrSegmentedSet', DsfrSegmentedSet)
  app.mount(container)
  apps.push(app)
  containers.push(container)
  return container
}

describe('configParam switch rendering', () => {
  it('marks the plugin-declared initial value in the rendered options', () => {
    const container = mountSwitch('enabled')
    expect(container.textContent).toContain('Activé — valeur par défaut')
    expect(container.textContent).toContain('Par Défaut')
    expect(container.textContent).toContain('Désactivé')
  })

  it('adds no marker when the initial value is the default one', () => {
    const container = mountSwitch('default')
    expect(container.textContent).toContain('Activé')
    expect(container.textContent).not.toContain('valeur par défaut')
  })
})
