import { describe, expect, it, vi } from 'vitest'
import { createMemberRoleSync } from './member-role-sync.js'

async function flush(ticks = 5) {
  for (let i = 0; i < ticks; i += 1) await Promise.resolve()
}

describe('createMemberRoleSync', () => {
  it('keeps the in-flight patch as the base of a toggle issued mid-flight', async () => {
    const patchCalls: string[][] = []
    let releaseFirst: (() => void) | undefined
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
    let calls = 0
    const patch = vi.fn((input: { roles: string[] }) => {
      calls += 1
      patchCalls.push(input.roles)
      return calls === 1 ? firstGate : Promise.resolve()
    })
    const sync = createMemberRoleSync(patch, () => {})

    const pendingA = sync.toggle(true, 'user-1', 'role-a', [])
    // Let the first PATCH actually depart before the second toggle lands.
    await flush()
    const pendingB = sync.toggle(true, 'user-1', 'role-b', [])
    releaseFirst?.()
    await Promise.all([pendingA, pendingB])

    expect(patchCalls).toEqual([['role-a'], ['role-a', 'role-b']])
  })

  it('reverts intent when a toggle is undone during the same burst', async () => {
    const patchCalls: string[][] = []
    const patch = vi.fn(async (input: { roles: string[] }) => { patchCalls.push(input.roles) })
    const sync = createMemberRoleSync(patch, () => {})

    const first = sync.toggle(true, 'user-1', 'role-a', [])
    await Promise.resolve()
    const second = sync.toggle(false, 'user-1', 'role-a', [])
    await Promise.all([first, second])

    expect(patchCalls).toEqual([[]])
  })

  it('serializes independent members without waiting on each other', async () => {
    const patch = vi.fn(async () => {})
    const sync = createMemberRoleSync(patch, () => {})

    await Promise.all([
      sync.toggle(true, 'user-1', 'role-a', []),
      sync.toggle(true, 'user-2', 'role-a', []),
    ])

    expect(patch).toHaveBeenCalledTimes(2)
  })

  it('propagates a patch failure and still unblocks the next toggle', async () => {
    const patch = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined)
    const sync = createMemberRoleSync(patch, () => {})

    const first = sync.toggle(true, 'user-1', 'role-a', [])
    await expect(first).rejects.toThrow('boom')
    const second = sync.toggle(true, 'user-1', 'role-b', [])
    await expect(second).resolves.toBeUndefined()
    expect(patch).toHaveBeenCalledTimes(2)
  })

  it('rejects every toggle covered by a failed batch and patches again on the next toggle', async () => {
    const patchCalls: string[][] = []
    const patch = vi.fn()
      .mockImplementationOnce(async (input: { roles: string[] }) => {
        patchCalls.push(input.roles)
        throw new Error('boom')
      })
      .mockImplementation(async (input: { roles: string[] }) => {
        patchCalls.push(input.roles)
      })
    const sync = createMemberRoleSync(patch, () => {})

    const first = sync.toggle(true, 'user-1', 'role-a', [])
    const second = sync.toggle(true, 'user-1', 'role-b', [])
    await expect(first).rejects.toThrow('boom')
    await expect(second).rejects.toThrow('boom')
    expect(patchCalls).toEqual([['role-a', 'role-b']])

    const third = sync.toggle(true, 'user-1', 'role-c', [])
    await expect(third).resolves.toBeUndefined()
    expect(patchCalls).toEqual([['role-a', 'role-b'], ['role-c']])
  })
})
