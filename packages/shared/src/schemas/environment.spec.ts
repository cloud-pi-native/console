import { describe, expect, it } from 'vitest'
import { EnvironmentLabelKeySchema, isValidEnvironmentLabelKey } from './environment.js'

describe('isValidEnvironmentLabelKey', () => {
  it('accepts a plain name and a prefixed key', () => {
    expect(isValidEnvironmentLabelKey('team')).toBe(true)
    expect(isValidEnvironmentLabelKey('example.com/team')).toBe(true)
  })

  it('rejects names over 63 characters', () => {
    expect(isValidEnvironmentLabelKey('a'.repeat(64))).toBe(false)
  })

  it('caps the prefix at 253 and the name at 63, with no total-length cap (Kubernetes IsQualifiedName)', () => {
    // prefix 253 + '/' + name 63 = 317 total: valid per Kubernetes validation.
    const maxKey = `${'a'.repeat(253)}/${'b'.repeat(63)}`
    expect(maxKey.length).toBe(317)
    expect(isValidEnvironmentLabelKey(maxKey)).toBe(true)
    expect(EnvironmentLabelKeySchema.safeParse(maxKey).success).toBe(true)
    // prefix over 253 is rejected even with a short name
    const longPrefix = `${'a'.repeat(254)}/name`
    expect(isValidEnvironmentLabelKey(longPrefix)).toBe(false)
    expect(EnvironmentLabelKeySchema.safeParse(longPrefix).success).toBe(false)
  })
})
