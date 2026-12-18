import { describe, expect, it } from 'vitest'
import { generateProjectWhereInput } from './project.utils'

function whereFor(query: Record<string, unknown>) {
  return generateProjectWhereInput({
    query: { filter: 'all', ...query } as never,
    requestorUserId: 'user-1',
    appVersion: '9.30.0',
  })
}

describe('generateProjectWhereInput archived exclusion', () => {
  it('excludes the _archived slug suffix when archived is in statusNotIn', () => {
    const where = whereFor({ statusNotIn: 'archived' })
    expect(where).toContainEqual({ status: { notIn: ['archived'] } })
    expect(where).toContainEqual({ NOT: { slug: { endsWith: '\\_archived' } } })
  })

  it('does not add the suffix exclusion without archived in statusNotIn', () => {
    const where = whereFor({ statusNotIn: 'failed' })
    expect(where).not.toContainEqual({ NOT: { slug: { endsWith: '\\_archived' } } })
  })

  it('does not add the suffix exclusion when statusNotIn is absent', () => {
    const where = whereFor({})
    expect(where).not.toContainEqual({ NOT: { slug: { endsWith: '\\_archived' } } })
  })
})
