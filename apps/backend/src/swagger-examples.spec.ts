import { describe, expect, it } from 'vitest'
import { exampleFromSchema, sampleUuid } from './swagger-examples'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/

describe('sampleUuid', () => {
  it('returns a stable, valid UUID per seed', () => {
    expect(sampleUuid('projectId')).toMatch(uuidPattern)
    expect(sampleUuid('projectId')).toBe(sampleUuid('projectId'))
    expect(sampleUuid('projectId')).not.toBe(sampleUuid('userId'))
  })
})

describe('exampleFromSchema', () => {
  it('prefers explicit example, default, const and enum values', () => {
    expect(exampleFromSchema({ type: 'string', example: 'given' })).toBe('given')
    expect(exampleFromSchema({ type: 'integer', default: 4 })).toBe(4)
    expect(exampleFromSchema({ const: 'all' })).toBe('all')
    expect(exampleFromSchema({ type: 'string', enum: ['archive', 'lock'] })).toBe('archive')
  })

  it('follows string formats and field names', () => {
    expect(exampleFromSchema({ type: 'string', format: 'uuid' }, 'id')).toMatch(uuidPattern)
    expect(exampleFromSchema({ type: 'string', format: 'date-time' })).toBe('2026-01-15T09:30:00.000Z')
    expect(exampleFromSchema({ type: 'string', format: 'email' })).toBe('prenom.nom@interieur.gouv.fr')
    expect(exampleFromSchema({ type: 'string' }, 'projectId')).toMatch(uuidPattern)
    expect(exampleFromSchema({ type: 'string' }, 'argocdUrl')).toMatch(/^https:\/\//)
    expect(exampleFromSchema({ type: 'string' }, 'lastLogin')).toBe('2026-01-15T09:30:00.000Z')
    expect(exampleFromSchema({ type: 'string' }, 'lastUse')).toBe('2026-01-15T09:30:00.000Z')
  })

  it('respects pattern and length constraints', () => {
    expect(exampleFromSchema({ type: 'string', pattern: '^[A-Z]+$' })).toBe('EXEMPLE')
    expect(exampleFromSchema({ type: 'string', minLength: 10 })).toHaveLength(10)
    expect(exampleFromSchema({ type: 'string', maxLength: 3 })).toHaveLength(3)
  })

  it('respects numeric bounds', () => {
    expect(exampleFromSchema({ type: 'integer', minimum: 5 })).toBe(5)
    expect(exampleFromSchema({ type: 'integer', minimum: 5, exclusiveMinimum: true })).toBe(6)
    expect(exampleFromSchema({ type: 'number', maximum: 0 })).toBe(0)
  })

  it('builds nested objects, arrays, records and nullable unions', () => {
    expect(exampleFromSchema({
      type: 'object',
      properties: {
        name: { type: 'string' },
        enabled: { type: 'boolean' },
        tags: { type: 'array', items: { type: 'string' } },
        owner: { anyOf: [{ type: 'null' }, { type: 'object', properties: { email: { type: 'string' } } }] },
        counts: { type: 'object', additionalProperties: { type: 'number', minimum: 0 } },
        anything: {},
      },
    })).toEqual({
      name: 'exemple',
      enabled: true,
      tags: ['exemple'],
      owner: { email: 'prenom.nom@interieur.gouv.fr' },
      counts: { cle: 0 },
    })
  })

  it('stops on self-referencing schemas', () => {
    const node: Record<string, any> = { type: 'object', properties: {} }
    node.properties.child = node
    expect(() => exampleFromSchema(node)).not.toThrow()
  })
})
