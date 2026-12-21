import { describe, expect, it, vi } from 'vitest'
import { makeGitbeakerRequestError } from './gitlab-testing.utils'
import { adminRoleFlag, ensure, ensureUsernames, generateAdminRoleMapping, generateUsername, generateUsernameCandidates, isCommitAlreadyApplied, isGitbeakerRace } from './gitlab.utils'

describe('isGitbeakerRace', () => {
  it('should match collision errors only', () => {
    expect(isGitbeakerRace(makeGitbeakerRequestError({ description: 'has already been taken', status: 400 }))).toBe(true)
    expect(isGitbeakerRace(makeGitbeakerRequestError({ description: 'Reference already exists', status: 400 }))).toBe(true)
    expect(isGitbeakerRace(makeGitbeakerRequestError({ description: '404 File Not Found', status: 404 }))).toBe(false)
    expect(isGitbeakerRace(makeGitbeakerRequestError({ description: 'Internal Server Error', status: 500 }))).toBe(false)
    expect(isGitbeakerRace(new Error('has already been taken'))).toBe(false)
  })
})

describe('isCommitAlreadyApplied', () => {
  it('should match name collisions and duplicate-commit 400s', () => {
    expect(isCommitAlreadyApplied(makeGitbeakerRequestError({ description: 'has already been taken', status: 400 }))).toBe(true)
    expect(isCommitAlreadyApplied(makeGitbeakerRequestError({ description: 'Internal Server Error', status: 400, statusText: 'Bad Request' }))).toBe(true)
    expect(isCommitAlreadyApplied(makeGitbeakerRequestError({ description: '404 File Not Found', status: 404 }))).toBe(false)
    expect(isCommitAlreadyApplied(makeGitbeakerRequestError({ description: 'Internal Server Error', status: 500 }))).toBe(false)
  })
})

describe('ensure', () => {
  it('should return the created value when create succeeds', async () => {
    const created = { id: 1 }
    await expect(ensure({ create: async () => created, reload: async () => undefined })).resolves.toBe(created)
  })

  it('should reload once on a create collision and never retry create', async () => {
    const existing = { id: 2 }
    const create = vi.fn(async () => {
      throw makeGitbeakerRequestError({ description: 'has already been taken', status: 400 })
    })
    const onCollision = vi.fn()
    const reload = vi.fn(async () => existing)

    await expect(ensure({ create, reload, onCollision })).resolves.toBe(existing)

    expect(create).toHaveBeenCalledOnce()
    expect(onCollision).toHaveBeenCalledOnce()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('should rethrow the original error when a collision finds nothing on reload', async () => {
    const error = makeGitbeakerRequestError({ description: 'has already been taken', status: 400 })
    await expect(ensure({ create: async () => { throw error }, reload: async () => undefined })).rejects.toBe(error)
  })

  it('should rethrow non-race errors without reloading', async () => {
    const error = makeGitbeakerRequestError({ description: 'Internal Server Error', status: 500 })
    const reload = vi.fn()

    await expect(ensure({ create: async () => { throw error }, reload })).rejects.toBe(error)

    expect(reload).not.toHaveBeenCalled()
  })
})

describe('generateAdminRoleMapping', () => {
  it('should resolve role ids from every configured group path', () => {
    const roles = [
      { id: 'admin-id', oidcGroup: '/console/admin' },
      { id: 'readonly-id', oidcGroup: '/console/readonly' },
      { id: 'security-id', oidcGroup: '/console/security' },
    ]

    expect(generateAdminRoleMapping(roles, ['/console/admin'], ['/console/readonly', '/console/security']))
      .toEqual({ adminRoleIds: ['admin-id'], auditorRoleIds: ['readonly-id', 'security-id'] })
  })

  it('should ignore unmatched paths and dedupe resolved ids', () => {
    const roles = [{ id: 'readonly-id', oidcGroup: '/console/readonly' }]

    expect(generateAdminRoleMapping(roles, ['/console/none'], ['/console/readonly', '/console/readonly']))
      .toEqual({ adminRoleIds: [], auditorRoleIds: ['readonly-id'] })
  })
})

describe('adminRoleFlag', () => {
  it('should stay undefined when no role id is resolved', () => {
    expect(adminRoleFlag({ adminRoleIds: ['x'] }, [])).toBeUndefined()
  })

  it('should match membership against any resolved role id', () => {
    expect(adminRoleFlag({ adminRoleIds: ['x'] }, ['y', 'x'])).toBe(true)
    expect(adminRoleFlag({ adminRoleIds: ['z'] }, ['y', 'x'])).toBe(false)
  })
})

describe('generateUsername', () => {
  it('should include the domain so distinct domains never collide on the same local part', () => {
    expect(generateUsername('marie@exemple.fr')).toBe('marie-exemple.fr')
    expect(generateUsername('marie@exemple.org')).toBe('marie-exemple.org')
  })

  it('should sanitize disallowed characters', () => {
    expect(generateUsername('ma.rie+dad@gouv.fr')).toBe('mariedad-gouv.fr')
  })

  it('should keep the sanitized local part for emails without a domain', () => {
    expect(generateUsername('marie')).toBe('marie')
  })
})

describe('generateUsernameCandidates', () => {
  it('should cover the legacy local part alongside the domain scheme', () => {
    expect(generateUsernameCandidates('marie@exemple.fr')).toEqual([
      'marie-exemple.fr',
      'marie',
    ])
  })
})

describe('ensureUsernames', () => {
  it('should create under the first candidate when no collision', async () => {
    const created = { id: 1 }
    const create = vi.fn(async () => created)
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr', username: 'marie-exemple.fr' }, create, reloadByEmail, { maxSuffixes: 3 })).resolves.toBe(created)

    expect(create).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledWith('marie-exemple.fr')
    expect(reloadByEmail).not.toHaveBeenCalled()
  })

  it('should converge on the same-email user when a racing instance created it', async () => {
    const existing = { id: 2, email: 'marie@exemple.fr' }
    const create = vi.fn()
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: 'has already been taken', status: 400 }))
      .mockResolvedValue({ id: 3 })
    const reloadByEmail = vi.fn(async () => existing)

    await expect(ensureUsernames({ email: 'marie@exemple.fr', username: 'marie-exemple.fr' }, create, reloadByEmail, { maxSuffixes: 3 })).resolves.toBe(existing)

    expect(create).toHaveBeenCalledOnce()
    expect(reloadByEmail).toHaveBeenCalledOnce()
  })

  it('should suffix the prefix on conflict before advancing to the next prefix', async () => {
    const created = { id: 4 }
    const create = vi.fn()
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 }))
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 }))
      .mockResolvedValue(created)
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr', username: 'marie' }, create, reloadByEmail, { maxSuffixes: 3 })).resolves.toBe(created)

    expect(create).toHaveBeenCalledTimes(3)
    expect(create).toHaveBeenNthCalledWith(1, 'marie')
    expect(create).toHaveBeenNthCalledWith(2, 'marie_1')
    expect(create).toHaveBeenNthCalledWith(3, 'marie_2')
  })

  it('should advance to the next prefix after exhausting the current prefix suffixes', async () => {
    const created = { id: 5 }
    const create = vi.fn()
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 }))
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 }))
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 }))
      .mockRejectedValueOnce(makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 }))
      .mockResolvedValueOnce(created)
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr' }, create, reloadByEmail, { maxSuffixes: 3 })).resolves.toBe(created)

    expect(create).toHaveBeenCalledTimes(5)
    expect(create).toHaveBeenNthCalledWith(4, 'marie-exemple.fr_3')
    expect(create).toHaveBeenNthCalledWith(5, 'marie')
  })

  it('should rethrow a non-username race after the email reload without advancing candidates', async () => {
    const create = vi.fn(async () => {
      throw makeGitbeakerRequestError({ description: 'has already been taken', status: 400 })
    })
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr' }, create, reloadByEmail, { maxSuffixes: 3 })).rejects.toThrow()

    expect(create).toHaveBeenCalledOnce()
    expect(reloadByEmail).toHaveBeenCalledOnce()
  })

  it('should propagate a non-collision error', async () => {
    const create = vi.fn(async () => {
      throw makeGitbeakerRequestError({ description: 'Internal Server Error', status: 500 })
    })
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr' }, create, reloadByEmail, { maxSuffixes: 3 })).rejects.toThrow()

    expect(create).toHaveBeenCalledOnce()
    expect(reloadByEmail).not.toHaveBeenCalled()
  })

  it('should honor the configured suffix bound', async () => {
    const create = vi.fn(async () => {
      throw makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 })
    })
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr' }, create, reloadByEmail, { maxSuffixes: 1 })).rejects.toThrow()

    expect(create).toHaveBeenCalledTimes(4)
  })

  it('should throw the last collision error when every candidate is taken', async () => {
    const create = vi.fn(async () => {
      throw makeGitbeakerRequestError({ description: { username: ['has already been taken'] }, status: 400 })
    })
    const reloadByEmail = vi.fn(async () => undefined)

    await expect(ensureUsernames({ email: 'marie@exemple.fr' }, create, reloadByEmail, { maxSuffixes: 3 })).rejects.toThrow()

    expect(create).toHaveBeenCalledTimes(8)
  })
})
