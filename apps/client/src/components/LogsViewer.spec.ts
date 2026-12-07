import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

import LogsViewer from './LogsViewer.vue'

vi.mock('@/router/index.js', () => ({
  default: { push: vi.fn(), replace: vi.fn(), currentRoute: { value: { query: {} } } },
}))

const apps: ReturnType<typeof createApp>[] = []
const containers: HTMLElement[] = []

afterEach(() => {
  apps.forEach(app => app.unmount())
  containers.forEach(container => container.remove())
  apps.length = 0
  containers.length = 0
})

const sampleLog = {
  id: 'log-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  userId: 'user-1',
  data: {
    messageResume: 'résumé du log',
    failed: ['step-a'],
    totalExecutionTime: 42,
  },
}

function mountLogsViewer(props: Record<string, unknown> = {}) {
  const container = document.createElement('div')
  document.body.append(container)
  const app = createApp({
    render: () => h(LogsViewer, {
      totalLength: 1,
      isUpdating: false,
      page: 0,
      logs: [sampleLog],
      ...props,
    }),
  })
  app.mount(container)
  apps.push(app)
  containers.push(container)
  return container
}

async function clickToggle(container: HTMLElement, testId: string) {
  const button = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
  expect(button, `toggle [data-testid="${testId}"]`).toBeTruthy()
  button!.click()
  await nextTick()
}

describe('logs viewer hide toggles', () => {
  it('shows the resume text instead of the JSON viewer when uncontrolled hideLogs flips', async () => {
    const container = mountLogsViewer()
    // full log rendered as JSON viewer (collapsed) — not the masked <pre>
    expect(container.querySelector('[data-testid="log-1-json"]')?.tagName).toBe('DIV')
    await clickToggle(container, 'showLogsBtn')
    expect(container.querySelector('[data-testid="showLogsBtn"]')?.getAttribute('title')).toBe('Afficher les logs')
    const masked = container.querySelector('[data-testid="log-1-json"]')
    expect(masked?.tagName).toBe('PRE')
    expect(masked?.textContent?.trim()).toBe('résumé du log')
    await clickToggle(container, 'showLogsBtn')
    expect(container.querySelector('[data-testid="log-1-json"]')?.tagName).toBe('DIV')
  })

  it('flips the details toggle label when uncontrolled hideLogDetails flips', async () => {
    const container = mountLogsViewer()
    expect(container.querySelector('[data-testid="logsDetailsBtn"]')?.getAttribute('title')).toBe('Masquer les clés non essentielles des logs')
    await clickToggle(container, 'logsDetailsBtn')
    expect(container.querySelector('[data-testid="logsDetailsBtn"]')?.getAttribute('title')).toBe('Afficher les logs en entier')
    expect(container.querySelector('[data-testid="log-1-json"]')?.tagName).toBe('DIV')
  })

  it('honours mode=hide as the uncontrolled seed', () => {
    const container = mountLogsViewer({ mode: 'hide' })
    const masked = container.querySelector('[data-testid="log-1-json"]')
    expect(masked?.tagName).toBe('PRE')
    expect(masked?.textContent?.trim()).toBe('résumé du log')
    // mode=hide renders no toggles — the view starts masked
    expect(container.querySelector('[data-testid="showLogsBtn"]')).toBeNull()
  })
})
