import { describe, expect, it } from 'vitest'
import { VaultRequestError, VaultSecretNotFoundError } from './vault-http-client.service'
import { generateAppRoleSecretIdPath, generateGitlabMirrorCredPath, generateProjectPath, generateSecretGroupPath, generateSonarqubeCredPath, generateTechReadOnlyCredPath, isVaultBadRequest, isVaultNotFound } from './vault.utils'

describe('vault path helpers', () => {
  it('joins the project root and slug', () => {
    expect(generateProjectPath('forge', 'my-project')).toBe('forge/my-project')
  })

  it('scopes a group to the project path', () => {
    expect(generateSecretGroupPath('forge', 'my-project', 'GITLAB')).toBe('forge/my-project/GITLAB')
  })

  it('scopes the AppRole secret-id to the project path', () => {
    expect(generateAppRoleSecretIdPath('forge', 'my-project')).toBe('forge/my-project/APPROLE_SECRET_ID')
  })

  it('scopes the GitLab mirror credentials per repository', () => {
    expect(generateGitlabMirrorCredPath('forge', 'my-project', 'repo-one')).toBe('forge/my-project/repo-one-mirror')
  })

  it('scopes the tech read-only credentials', () => {
    expect(generateTechReadOnlyCredPath('forge', 'my-project')).toBe('forge/my-project/tech/GITLAB_MIRROR')
  })

  it('scopes the SonarQube credentials', () => {
    expect(generateSonarqubeCredPath('forge', 'my-project')).toBe('forge/my-project/SONAR')
  })
})

describe('vault error guards', () => {
  it('isVaultNotFound matches a VaultSecretNotFoundError', () => {
    expect(isVaultNotFound(new VaultSecretNotFoundError('missing'))).toBe(true)
    expect(isVaultNotFound(new VaultRequestError('HttpError', 'conflict', { status: 409 }))).toBe(false)
    expect(isVaultNotFound(new Error('boom'))).toBe(false)
  })

  it('isVaultBadRequest matches a 400 VaultRequestError', () => {
    expect(isVaultBadRequest(new VaultRequestError('HttpError', 'bad request', { status: 400 }))).toBe(true)
    expect(isVaultBadRequest(new VaultRequestError('HttpError', 'conflict', { status: 409 }))).toBe(false)
    expect(isVaultBadRequest(new VaultSecretNotFoundError('missing'))).toBe(false)
    expect(isVaultBadRequest(new Error('boom'))).toBe(false)
  })
})
