import { createRequire } from 'node:module'
import { getOpenApiDocument } from '@cpn-console/shared'
import { beforeEach, describe, expect, it } from 'vitest'

describe('openApiDocument', () => {
  let document: Awaited<ReturnType<typeof getOpenApiDocument>>

  beforeEach(async () => {
    document = await getOpenApiDocument({ version: '9.29.0' })
  })

  const operations = () => Object.entries(document.paths).flatMap(([path, methods]) => Object.entries(methods).map(([method, operation]) => ({ path, method, operation })))

  it('should be generated from the console version and description', () => {
    expect(document.info.version).toBe('9.29.0')
    expect(document.info.title).toBe('Console Cloud π Native')
    expect(document.info.description).toContain('API de la Console')
  })

  it('should declare the console token security scheme and apply it globally', () => {
    expect(document.components.securitySchemes.dsoToken).toMatchObject({ type: 'apiKey', in: 'header', name: 'x-dso-token' })
    expect(document.security).toEqual([{ dsoToken: [] }])
  })

  it('should give every operation a unique operationId and a business tag', () => {
    const all = operations()
    expect(all.length).toBeGreaterThan(0)
    const operationIds = all.map(({ operation }) => operation.operationId)
    expect(operationIds.every(operationId => typeof operationId === 'string' && operationId.length > 0)).toBe(true)
    expect(new Set(operationIds).size).toBe(operationIds.length)
    const tags = document.tags.map(tag => tag.name)
    expect(tags).toContain('projects')
    for (const { path, method, operation } of all) {
      expect(operation.tags, `${method} ${path}`).toEqual([path.split('/')[3]])
    }
  })

  it('should document the shared error envelope on error responses', () => {
    for (const { path, method, operation } of operations()) {
      for (const code of Object.keys(operation.responses ?? {})) {
        if (Number(code) >= 400) {
          expect(JSON.stringify(operation.responses[code]), `${method} ${path} ${code}`).toMatch(/statusCode|"properties":\{\}/)
        }
      }
    }
  })

  it('should carry the version the CI script serializes', () => {
    const { version } = createRequire(import.meta.url)('../../../package.json')
    expect(document.info.version).toBe(version)
  })
})
