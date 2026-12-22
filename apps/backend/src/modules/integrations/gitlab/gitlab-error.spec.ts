import type { GitlabError } from './gitlab-error'
import { NotFoundException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { GitlabGroupNotFoundError, GitlabInvalidMirrorError, GitlabMirrorConfigError, GitlabMirrorRepoNotFoundError, GitlabProjectNotFoundError, GitlabProjectRootConfigError, GitlabRepoPathError, GitlabTargetRepoNotFoundError, GitlabUsernameConflictError, GitlabUserNotFoundError } from './gitlab-error'

describe('gitlabError', () => {
  it('should carry a 404 status and the operation for a missing group', () => {
    const error = new GitlabGroupNotFoundError('Unable to retrieve gitlab project group for pnm', 'createMirrorAccessToken')

    expect(error).toBeInstanceOf(NotFoundException)
    expect(error.getStatus()).toBe(404)
    expect(error.operation).toBe('createMirrorAccessToken')
  })

  it('should carry a 409 status and the operation for a username conflict', () => {
    const error = new GitlabUsernameConflictError('All GitLab username candidates are taken for a@b.c', 'ensureUser')

    expect(error.getStatus()).toBe(409)
    expect(error.operation).toBe('ensureUser')
  })

  it('should carry a 502 status and the operation for a config guard', () => {
    const error = new GitlabMirrorConfigError('GITLAB_URL is required', 'configureRepositoryMirroring')

    expect(error.getStatus()).toBe(502)
    expect(error.operation).toBe('configureRepositoryMirroring')
  })

  it('should keep the error set exhaustive and deterministic', () => {
    const expectedStatuses = {
      GitlabGroupNotFoundError: 404,
      GitlabMirrorRepoNotFoundError: 404,
      GitlabTargetRepoNotFoundError: 404,
      GitlabProjectNotFoundError: 404,
      GitlabUserNotFoundError: 404,
      GitlabUsernameConflictError: 409,
      GitlabProjectRootConfigError: 502,
      GitlabRepoPathError: 502,
      GitlabMirrorConfigError: 502,
      GitlabInvalidMirrorError: 502,
    } as const
    const cases: GitlabError[] = [
      new GitlabGroupNotFoundError('message'),
      new GitlabMirrorRepoNotFoundError('message'),
      new GitlabTargetRepoNotFoundError('message'),
      new GitlabProjectNotFoundError('message'),
      new GitlabUserNotFoundError('message'),
      new GitlabUsernameConflictError('message'),
      new GitlabProjectRootConfigError('message'),
      new GitlabRepoPathError('message'),
      new GitlabMirrorConfigError('message'),
      new GitlabInvalidMirrorError('message'),
    ]

    expect(cases).toHaveLength(Object.keys(expectedStatuses).length)
    for (const error of cases) {
      expect(error.getStatus()).toBe(expectedStatuses[error.constructor.name as keyof typeof expectedStatuses])
    }
  })
})
