import type { AppRoute, AppRouter } from '@ts-rest/core'
import { isAppRoute } from '@ts-rest/core'
import { describe, expect, it } from 'vitest'
import { getContract } from '../api-client.js'

function listRoutes(router: AppRouter, parent = ''): [string, AppRoute][] {
  return Object.entries(router).flatMap(([key, value]): [string, AppRoute][] => {
    const name = parent ? `${parent}.${key}` : key
    return isAppRoute(value) ? [[name, value]] : listRoutes(value, name)
  })
}

describe('contracts', () => {
  it('should give every route a summary and a description', async () => {
    const routes = listRoutes(await getContract())
    const undocumented = routes
      .filter(([, route]) => !route.summary?.trim() || !route.description?.trim())
      .map(([name]) => name)

    expect(routes.length).toBeGreaterThan(0)
    expect(undocumented).toEqual([])
  })
})
