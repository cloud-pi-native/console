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

  it('caps the whole key (prefix + "/" + name) at 253 characters', () => {
    const prefix = 'a'.repeat(190) // valid DNS-ish prefix below 253 alone
    const name = 'b'.repeat(63)
    const key = `${prefix}/${name}`
    expect(key.length).toBeGreaterThan(253)
    expect(isValidEnvironmentLabelKey(key)).toBe(false)
    expect(EnvironmentLabelKeySchema.safeParse(key).success).toBe(false)
    // 253 total is accepted when each part is within its own limit
    const fitting = `${'a'.repeat(189)}/${'b'.repeat(63)}`
    expect(fitting.length).toBe(253)
    expect(isValidEnvironmentLabelKey(fitting)).toBe(true)
  })
})
