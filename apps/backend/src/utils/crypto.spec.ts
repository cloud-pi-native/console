import { describe, expect, it } from 'vitest'
import { generateProjectKey, generateRandomPassword, generateTokenPair } from './crypto.utils'

describe('generateRandomPassword', () => {
  // SonarQube 26.10 refuses a password that lacks any of these classes; a plain random draw
  // misses the special class in ~6% of 30-char passwords, which failed the adoption path.
  it('always contains every character class present in the alphabet', () => {
    for (let i = 0; i < 500; i++) {
      const password = generateRandomPassword(30)
      expect(password).toHaveLength(30)
      expect(password).toMatch(/[a-z]/)
      expect(password).toMatch(/[A-Z]/)
      expect(password).toMatch(/\d/)
      expect(password).toMatch(/[^a-z\d]/i)
    }
  })

  it('only requires the classes present in the alphabet', () => {
    for (let i = 0; i < 500; i++) {
      const password = generateRandomPassword(30, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
      expect(password).toMatch(/^[a-z\d]{30}$/i)
      expect(password).toMatch(/[a-z]/)
      expect(password).toMatch(/[A-Z]/)
      expect(password).toMatch(/\d/)
    }
  })

  it('does not throw when the length is below the number of classes', () => {
    expect(generateRandomPassword(1)).toHaveLength(1)
    expect(generateRandomPassword(0)).toBe('')
  })
})

describe('generateProjectKey', () => {
  it('produces stable known keys', () => {
    // Golden values: existing SonarQube projects were created with these exact keys,
    // and reconciliation recomputes them to decide ownership. Any change here means
    // the console would stop recognizing (and could delete) existing projects.
    expect(generateProjectKey('my-app', 'my-repo')).toBe('my-app-my-repo-923f')
    expect(generateProjectKey('my-app', 'front')).toBe('my-app-front-1013')
    expect(generateProjectKey('my-app', 'api')).toBe('my-app-api-a814')
  })

  it('disambiguates identical slug-repo concatenations via the hash suffix', () => {
    // "my-app" + "front-api" and "my-app-front" + "api" share the prefix
    // "my-app-front-api-"; only the repo hash tells them apart.
    expect(generateProjectKey('my-app', 'front-api')).not.toBe(generateProjectKey('my-app-front', 'api'))
  })
})

describe('generateTokenPair', () => {
  it('returns a plaintext token and a sha256 hex hash', () => {
    const { password, hash } = generateTokenPair()

    expect(password).toHaveLength(48)
    expect(password).toMatch(/^[a-z0-9-]+$/i)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('honours a custom length', () => {
    const { password, hash } = generateTokenPair(64)

    expect(password).toHaveLength(64)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('produces distinct tokens on each call', () => {
    const first = generateTokenPair()
    const second = generateTokenPair()

    expect(first.password).not.toBe(second.password)
    expect(first.hash).not.toBe(second.hash)
  })

  it('does not embed the plaintext token in the hash', () => {
    const { password, hash } = generateTokenPair()

    expect(hash).not.toContain(password)
  })
})
