import type { ProjectPolicyConfig } from './project.policy'
import { ConflictException, ForbiddenException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { ProjectPermissionService } from './project.service'

function makePolicy(overrides: Partial<ProjectPolicyConfig> = {}): ProjectPolicyConfig {
  return {
    adminPermissions: [],
    userTypes: [],
    projectPermissions: [],
    projectStatuses: [],
    projectLocked: undefined,
    projectAccess: false,
    ...overrides,
  }
}

describe('projectPermissionService > validateProjectStatus', () => {
  const service = new ProjectPermissionService()

  it('allows any status when the policy lists none', () => {
    expect(() => service.validateProjectStatus(makePolicy(), 'archived')).not.toThrow()
  })

  it('allows a listed status', () => {
    const policy = makePolicy({ projectStatuses: ['initializing', 'created', 'failed', 'warning'] })
    expect(() => service.validateProjectStatus(policy, 'created')).not.toThrow()
  })

  it('rejects an unlisted status e.g. archived', () => {
    const policy = makePolicy({ projectStatuses: ['initializing', 'created', 'failed', 'warning'] })
    expect(() => service.validateProjectStatus(policy, 'archived')).toThrow(ConflictException)
  })

  it('rejects a missing project status', () => {
    const policy = makePolicy({ projectStatuses: ['created'] })
    expect(() => service.validateProjectStatus(policy, undefined)).toThrow(ConflictException)
  })
})

describe('projectPermissionService > validate', () => {
  const service = new ProjectPermissionService()

  it('refuses a caller without permission before telling the state of the project', () => {
    const policy = makePolicy({ projectPermissions: ['Manage'], projectStatuses: ['created'], projectLocked: false })
    const project = { id: 'project-id', slug: 'project', status: 'archived', locked: true, projectPermissions: 0n } as const

    expect(() => service.validate(policy, project, { userId: 'user-id' })).toThrow(ForbiddenException)
    expect(() => service.validate(policy, { ...project, projectPermissions: 2n }, { userId: 'user-id' })).toThrow(ConflictException)
  })
})
