import type { ConfigType } from '@nestjs/config'
import type { DeepMockProxy } from 'vitest-mock-extended'
import { ENABLED } from '@cpn-console/shared'
import { faker } from '@faker-js/faker'
import { AccessLevel } from '@gitbeaker/core'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { gitlabConfigFactory } from '../../../config/gitlab.config'
import { makeAdminRoleEventPayload, makeZoneEventPayload } from '../../core/events/app-events-testing.utils'
import { makeProjectMemberUser } from '../../core/project-members/project-members-testing.utils'
import { makeProjectRole } from '../../core/project-roles/project-roles-testing.utils'
import { OBSERVABILITY_REPOSITORY } from '../observability/observability.constants'
import { VaultClientService } from '../vault/vault-client.service'
import { GitlabClientService } from './gitlab-client.service'
import { GitlabDatastoreService } from './gitlab-datastore.service'
import { makeAccessTokenExposedSchema, makeExpandedUserSchema, makeGroupSchema, makeMemberSchema, makePipeline, makePipelineTriggerToken, makeProjectSchema, makeProjectWithDetails, makeUser, makeVaultSecret } from './gitlab-testing.utils'
import { INFRA_APPS_REPO_NAME, MIRROR_REPO_NAME, PLUGIN_NAME, TOPIC_PLUGIN_MANAGED, TOPIC_SYSTEM_MANAGED } from './gitlab.constants'
import { GitlabService } from './gitlab.service'

describe('gitlabService', () => {
  let service: GitlabService
  let gitlab: DeepMockProxy<GitlabClientService>
  let vault: DeepMockProxy<VaultClientService>
  let datastore: DeepMockProxy<GitlabDatastoreService>
  let config: DeepMockProxy<ConfigType<typeof gitlabConfigFactory>>

  beforeEach(async () => {
    gitlab = mockDeep<GitlabClientService>()
    datastore = mockDeep<GitlabDatastoreService>({
      getAdminPluginConfig: vi.fn().mockResolvedValue(null),
      getAdminRolesByOidcGroups: vi.fn().mockResolvedValue([]),
    })
    vault = mockDeep<VaultClientService>({
      writeGitlabMirrorCreds: vi.fn().mockResolvedValue(undefined),
      deleteGitlabMirrorCreds: vi.fn().mockResolvedValue(undefined),
      writeTechReadOnlyCreds: vi.fn().mockResolvedValue(undefined),
      writeMirrorTriggerToken: vi.fn().mockResolvedValue(undefined),
      readTechnReadOnlyCreds: vi.fn().mockResolvedValue(null),
      readGitlabMirrorCreds: vi.fn().mockResolvedValue(null),
    })
    config = mockDeep<ConfigType<typeof gitlabConfigFactory>>({ projectRootDir: 'forge', url: 'https://gitlab.example.com', mirrorTokenRotationThresholdDays: 250 })

    const moduleRef = await Test.createTestingModule({
      providers: [
        GitlabService,
        { provide: GitlabClientService, useValue: gitlab },
        { provide: GitlabDatastoreService, useValue: datastore },
        { provide: VaultClientService, useValue: vault },
        { provide: gitlabConfigFactory.KEY, useValue: config },
      ],
    }).compile()

    service = moduleRef.get(GitlabService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('handleProjectMemberUpsert', () => {
    it('should reconcile project members on projectMember.upsert', async () => {
      const project = makeProjectWithDetails({
        members: [{ user: { id: 'u1', email: 'member@example.com', firstName: 'New', lastName: 'User', adminRoleIds: [] }, roleIds: [] }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      datastore.getProject.mockResolvedValue(project)
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async user => makeExpandedUserSchema({
        id: user.email === 'member@example.com' ? 999 : 998,
        email: user.email,
        username: user.email.split('@')[0] ?? user.email,
        name: user.name,
      }))

      const result = await service.handleProjectMemberUpsert({ projectId: project.id, userIds: ['u1'] })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 999, AccessLevel.GUEST)
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 998, AccessLevel.OWNER)
    })

    it('should fail with KO when the project no longer exists on projectMember.upsert', async () => {
      datastore.getProject.mockResolvedValue(null)

      const result = await service.handleProjectMemberUpsert({ projectId: 'missing', userIds: ['u1'] })

      expect(result.gitlab.status).toBe('KO')
    })
  })

  describe('handleProjectMemberDelete', () => {
    it('should remove the group member on projectMember.delete', async () => {
      const project = makeProjectWithDetails()
      const group = makeGroupSchema({ id: 321, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      datastore.getProject.mockResolvedValue(project)
      datastore.getUser.mockResolvedValue(makeUser({ id: 'u1', email: 'leaver@example.com' }))
      gitlab.getUserByEmail.mockResolvedValue(makeExpandedUserSchema({ id: 555, email: 'leaver@example.com', username: 'leaver', name: 'Leaver User' }))
      gitlab.getProjectGroup.mockResolvedValue(group)

      const result = await service.handleProjectMemberDelete({ projectId: project.id, userId: 'u1' })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.removeGroupMember).toHaveBeenCalledWith(group, 555)
    })

    it('should tolerate a user absent from GitLab on projectMember.delete', async () => {
      datastore.getProject.mockResolvedValue(makeProjectWithDetails())
      datastore.getUser.mockResolvedValue(makeUser({ id: 'u1', email: 'ghost@example.com' }))
      gitlab.getUserByEmail.mockResolvedValue(null)

      const result = await service.handleProjectMemberDelete({ projectId: 'p1', userId: 'u1' })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })

    it('should tolerate a missing GitLab group on projectMember.delete', async () => {
      datastore.getProject.mockResolvedValue(makeProjectWithDetails())
      datastore.getUser.mockResolvedValue(makeUser({ id: 'u1', email: 'leaver@example.com' }))
      gitlab.getUserByEmail.mockResolvedValue(makeExpandedUserSchema({ id: 555, email: 'leaver@example.com', username: 'leaver', name: 'Leaver User' }))
      gitlab.getProjectGroup.mockResolvedValue(undefined)

      const result = await service.handleProjectMemberDelete({ projectId: 'p1', userId: 'u1' })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })
  })

  describe('handleUpsert', () => {
    it('should reconcile project members and repositories', async () => {
      const project = makeProjectWithDetails()
      const group = makeGroupSchema({
        id: 123,
        full_path: 'forge/console/project-1',
        full_name: 'forge/console/project-1',
        name: 'project-1',
        path: 'project-1',
        parent_id: 1,
      })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectGroupRepoSettings.mockResolvedValue(makeProjectSchema({ id: 1 }))
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureInfraGroupRepoPublicUrl.mockResolvedValue('https://gitlab.internal/repo')
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())
      gitlab.ensureUser.mockResolvedValue(makeExpandedUserSchema({ id: 123, username: 'user' }))

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.ensureProjectSubGroup).toHaveBeenCalledWith(project.slug)
      expect(gitlab.getGroupMembers).toHaveBeenCalledWith(group)
      expect(gitlab.getGroupRepos).toHaveBeenCalledWith(group.id)
    })

    it('should remove orphan member if purge enabled', async () => {
      const project = makeProjectWithDetails({
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 999, username: 'orphan' })])
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.removeGroupMember).toHaveBeenCalledWith(group, 999)
    })

    it('should not remove managed user (bot) even if purge enabled', async () => {
      const project = makeProjectWithDetails({
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 888, username: 'group_123_bot' })])
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })

    it('should not remove an email-less member matched by managed user id even if purge enabled', async () => {
      const project = makeProjectWithDetails({
        members: [{ user: { id: 'u1', email: 'marie@exemple.fr', firstName: 'Marie', lastName: 'Member', adminRoleIds: [] }, roleIds: [] }],
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      // Legacy account: username carries a suffix no candidate matches and the
      // member row carries no email - only the managed-id attribute can save it.
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 777, username: 'marie_1', email: undefined })])
      gitlab.getUserManagedUserId.mockResolvedValue('u1')
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.getUserManagedUserId).toHaveBeenCalledWith(777)
      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })

    it('should remove an email-less member whose managed id is unknown even if purge enabled', async () => {
      const project = makeProjectWithDetails({
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 777, username: 'ghost', email: undefined })])
      gitlab.getUserManagedUserId.mockResolvedValue('u-unknown')
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.removeGroupMember).toHaveBeenCalledWith(group, 777)
    })

    it('should keep an email-less member when the managed-id attribute read fails, even with purge enabled', async () => {
      const project = makeProjectWithDetails({
        members: [{ user: { id: 'u1', email: 'marie@exemple.fr', firstName: 'Marie', lastName: 'Member', adminRoleIds: [] }, roleIds: [] }],
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 777, username: 'marie_1', email: undefined })])
      // Read failure (not a 404 absence): the purge must not remove the member.
      gitlab.getUserManagedUserId.mockRejectedValue(new Error('gitlab read failure'))
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.getUserManagedUserId).toHaveBeenCalledWith(777)
      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })

    it('should not remove orphan member if purge disabled', async () => {
      const project = makeProjectWithDetails()
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 999, username: 'orphan' })])
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })

    it('should not purge an existing member whose username follows the legacy local-part scheme', async () => {
      const project = makeProjectWithDetails({
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
        members: [{ user: { id: 'u1', email: 'marie@exemple.fr', firstName: 'Marie', lastName: 'Fr', adminRoleIds: [] }, roleIds: [] }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 777, username: 'marie' })])
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.removeGroupMember).not.toHaveBeenCalled()
    })

    it('should delete orphan repositories if purge enabled', async () => {
      const project = makeProjectWithDetails({
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
        repositories: [],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const orphanRepo = makeProjectSchema({ name: 'orphan-repo', topics: [TOPIC_PLUGIN_MANAGED] })
      const unmanagedRepo = makeProjectSchema({ name: 'unmanaged-repo', topics: [] })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockImplementation(() => (async function* () {
        yield orphanRepo
        yield unmanagedRepo
      })())
      gitlab.deleteProjectGroupRepo.mockResolvedValue(undefined)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledWith(project.slug, 'orphan-repo')
      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledTimes(1)
    })

    it('should delete owned orphan repositories even when purge is disabled', async () => {
      // Aligns with the legacy Fastify server: an explicit repository deletion drops the
      // DB row and relies on this reconciliation to remove the GitLab project. The opt-in
      // `purge` gate must not block that path, so owned orphans are always deleted.
      const project = makeProjectWithDetails({
        repositories: [],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const orphanRepo = makeProjectSchema({ name: 'orphan-repo', topics: [TOPIC_PLUGIN_MANAGED] })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockImplementation(() => (async function* () {
        yield orphanRepo
      })())
      gitlab.deleteProjectGroupRepo.mockResolvedValue(undefined)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledWith(project.slug, 'orphan-repo')
      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledTimes(1)
    })

    it('should never delete system repositories (infra-apps, mirror) even though they are not in project.repositories', async () => {
      const project = makeProjectWithDetails({ repositories: [] })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const infraApps = makeProjectSchema({ name: INFRA_APPS_REPO_NAME, topics: [TOPIC_PLUGIN_MANAGED, TOPIC_SYSTEM_MANAGED] })
      const mirror = makeProjectSchema({ name: MIRROR_REPO_NAME, topics: [TOPIC_PLUGIN_MANAGED, TOPIC_SYSTEM_MANAGED] })
      const userRepo = makeProjectSchema({ name: 'user-repo', topics: [TOPIC_PLUGIN_MANAGED] })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockImplementation(() => (async function* () {
        yield infraApps
        yield mirror
        yield userRepo
      })())
      gitlab.deleteProjectGroupRepo.mockResolvedValue(undefined)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledTimes(1)
      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledWith(project.slug, 'user-repo')
      expect(gitlab.deleteProjectGroupRepo).not.toHaveBeenCalledWith(project.slug, INFRA_APPS_REPO_NAME)
      expect(gitlab.deleteProjectGroupRepo).not.toHaveBeenCalledWith(project.slug, MIRROR_REPO_NAME)
    })

    it('should never delete the observability system repository (infra-observability) even though it is not in project.repositories', async () => {
      const project = makeProjectWithDetails({ repositories: [] })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const observabilityRepo = makeProjectSchema({ name: OBSERVABILITY_REPOSITORY, topics: [TOPIC_PLUGIN_MANAGED, TOPIC_SYSTEM_MANAGED] })
      const userRepo = makeProjectSchema({ name: 'user-repo', topics: [TOPIC_PLUGIN_MANAGED] })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockImplementation(() => (async function* () {
        yield observabilityRepo
        yield userRepo
      })())
      gitlab.deleteProjectGroupRepo.mockResolvedValue(undefined)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledTimes(1)
      expect(gitlab.deleteProjectGroupRepo).toHaveBeenCalledWith(project.slug, 'user-repo')
      expect(gitlab.deleteProjectGroupRepo).not.toHaveBeenCalledWith(project.slug, OBSERVABILITY_REPOSITORY)
    })

    it('should not delete orphan repositories without the correct topic even if purge enabled', async () => {
      const project = makeProjectWithDetails({
        plugins: [{ pluginName: PLUGIN_NAME, key: 'purge', value: ENABLED }],
        repositories: [],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const orphanRepoWithoutTopic = makeProjectSchema({ name: 'orphan-repo', topics: [] })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockImplementation(() => (async function* () {
        yield orphanRepoWithoutTopic
      })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.deleteProjectGroupRepo).not.toHaveBeenCalled()
    })

    it('should create gitlab user if not exists', async () => {
      const project = makeProjectWithDetails({
        owner: { id: 'o1', email: 'owner@example.com', firstName: 'Owner', lastName: 'User', adminRoleIds: [] },
        members: [{ user: { id: 'u1', email: 'new@example.com', firstName: 'New', lastName: 'User', adminRoleIds: [] }, roleIds: [] }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async (user) => {
        return makeExpandedUserSchema({
          id: user.email === 'new@example.com' ? 999 : 998,
          email: user.email,
          username: user.email.split('@')[0] ?? user.email,
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.com' }),
        expect.objectContaining({ cpnUserId: 'u1' }),
      )
      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'owner@example.com' }),
        expect.objectContaining({ cpnUserId: 'o1' }),
      )
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 999, AccessLevel.GUEST)
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 998, AccessLevel.OWNER)
    })

    it('should map roles to access levels and apply highest level', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        roles: [
          { id: 'r-reporter', oidcGroup: '/project-1/console/readonly' },
          { id: 'r-developer', oidcGroup: '/project-1/console/developer' },
          { id: 'r-devops', oidcGroup: '/project-1/console/devops' },
          { id: 'r-maintainer', oidcGroup: '/project-1/console/admin' },
          { id: 'r-unknown', oidcGroup: '/other/group' },
        ],
        members: [
          { user: { id: 'u1', email: 'reporter@example.com', firstName: 'Rep', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-reporter'] },
          { user: { id: 'u2', email: 'developer@example.com', firstName: 'Dev', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-developer'] },
          { user: { id: 'u3', email: 'devops@example.com', firstName: 'Ops', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-devops'] },
          { user: { id: 'u4', email: 'maintainer@example.com', firstName: 'Main', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-maintainer'] },
          { user: { id: 'u5', email: 'mixed@example.com', firstName: 'Mixed', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-reporter', 'r-developer'] },
        ],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async (user) => {
        const idByEmail: Record<string, number> = {
          'reporter@example.com': 101,
          'developer@example.com': 102,
          'devops@example.com': 103,
          'maintainer@example.com': 104,
          'mixed@example.com': 105,
          'owner@example.com': 100,
        }
        return makeExpandedUserSchema({
          id: idByEmail[user.email] ?? 999,
          email: user.email,
          username: user.email.split('@')[0] ?? user.email,
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 101, AccessLevel.REPORTER)
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 102, AccessLevel.DEVELOPER)
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 103, AccessLevel.MAINTAINER)
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 104, AccessLevel.MAINTAINER)
      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 105, AccessLevel.DEVELOPER)
    })

    it('should map the admin role to maintainer even when a persisted suffix omits it', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        roles: [{ id: 'r-admin', oidcGroup: '/project-1/console/admin' }],
        members: [
          { user: { id: 'u2', email: 'admin-role@example.com', firstName: 'Admin', lastName: 'Role', adminRoleIds: [] }, roleIds: ['r-admin'] },
        ],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      vi.mocked(datastore.getAdminPluginConfig).mockImplementation(async (_pluginName: string, key: string) =>
        key === 'projectMaintainerGroupPathSuffix' ? '/console/devops' : null,
      )
      try {
        gitlab.ensureProjectSubGroup.mockResolvedValue(group)
        gitlab.getGroupMembers.mockResolvedValue([])
        gitlab.ensureUser.mockResolvedValue(makeExpandedUserSchema({ id: 102, email: 'owner-role@example.com' }))
        gitlab.getGroupRepos.mockReturnValue((async function* () { })())
        gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
        gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

        datastore.getProject.mockResolvedValue(project)
        await service.handleUpsert({ projectId: project.id })
      } finally {
        vi.mocked(datastore.getAdminPluginConfig).mockResolvedValue(null)
      }

      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 102, AccessLevel.MAINTAINER)
    })

    it('should prioritize higher access level when oidc group appears in multiple paths', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        roles: [
          { id: 'r-devops', oidcGroup: '/project-1/console/devops' },
        ],
        members: [
          { user: { id: 'u1', email: 'devops@example.com', firstName: 'Ops', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-devops'] },
        ],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async (user) => {
        return makeExpandedUserSchema({
          id: user.email === 'devops@example.com' ? 101 : 100,
          email: user.email,
          username: user.email.split('@')[0] ?? user.email,
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 101, AccessLevel.MAINTAINER)
    })

    it('should map security project role to reporter access level', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        roles: [
          { id: 'r-security', oidcGroup: '/project-1/console/security' },
        ],
        members: [
          { user: { id: 'u1', email: 'security@example.com', firstName: 'Sec', lastName: 'User', adminRoleIds: [] }, roleIds: ['r-security'] },
        ],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async (user) => {
        return makeExpandedUserSchema({
          id: user.email === 'security@example.com' ? 105 : 100,
          email: user.email,
          username: user.email.split('@')[0] ?? user.email,
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.addGroupMember).toHaveBeenCalledWith(group, 105, AccessLevel.REPORTER)
    })

    it('should downgrade existing member to guest when no role maps to an access level', async () => {
      const project = makeProjectWithDetails({
        roles: [{ id: 'r-unknown', oidcGroup: '/other/group' }],
        members: [{ user: { id: 'u1', email: 'no-access@example.com', firstName: 'No', lastName: 'Access', adminRoleIds: [] }, roleIds: ['r-unknown'] }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([makeMemberSchema({ id: 105, username: 'no-access', access_level: AccessLevel.REPORTER })])
      gitlab.ensureUser.mockImplementation(async (user) => {
        return makeExpandedUserSchema({
          id: user.email === 'no-access@example.com' ? 105 : 100,
          email: user.email,
          username: user.email.split('@')[0] ?? user.email,
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.editGroupMember).toHaveBeenCalledWith(group, 105, AccessLevel.GUEST)
      expect(gitlab.removeGroupMember).not.toHaveBeenCalledWith(group, 105)
    })

    it('should bind builtin roles (admin/auditor) when role ids are resolved', async () => {
      const project = makeProjectWithDetails({
        owner: { id: 'o1', email: 'owner@example.com', firstName: 'Owner', lastName: 'User', adminRoleIds: ['admin-role-id'] },
        members: [
          { user: { id: 'u1', email: 'admin@example.com', firstName: 'Admin', lastName: 'User', adminRoleIds: ['admin-role-id'] }, roleIds: [] },
          { user: { id: 'u2', email: 'auditor@example.com', firstName: 'Auditor', lastName: 'User', adminRoleIds: ['auditor-role-id'] }, roleIds: [] },
        ],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      datastore.getAdminPluginConfig.mockImplementation(async (_pluginName: string, key: string) => {
        if (key === 'adminGroupPath') return '/console/admin'
        if (key === 'auditorGroupPath') return '/console/readonly'
        return null
      })
      datastore.getAdminRolesByOidcGroups.mockResolvedValue([
        { id: 'admin-role-id', oidcGroup: '/console/admin' },
        { id: 'auditor-role-id', oidcGroup: '/console/readonly' },
      ])

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async (user) => {
        return makeExpandedUserSchema({
          id: faker.number.int(),
          email: user.email,
          username: user.email.split('@')[0],
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'admin@example.com', admin: true }),
        expect.objectContaining({ cpnUserId: 'u1' }),
      )
      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'auditor@example.com', auditor: true }),
        expect.objectContaining({ cpnUserId: 'u2' }),
      )
      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'owner@example.com', admin: true }),
        expect.objectContaining({ cpnUserId: 'o1' }),
      )
    })

    it('should never demote a GitLab admin whose role is not mapped on the project', async () => {
      const project = makeProjectWithDetails({
        owner: { id: 'o1', email: 'owner@example.com', firstName: 'Owner', lastName: 'User', adminRoleIds: [] },
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      datastore.getAdminPluginConfig.mockImplementation(async (_pluginName: string, key: string) => {
        if (key === 'adminGroupPath') return '/console/admin'
        return null
      })
      datastore.getAdminRolesByOidcGroups.mockResolvedValue([
        { id: 'admin-role-id', oidcGroup: '/console/admin' },
      ])

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockResolvedValue(makeExpandedUserSchema({ id: 777, email: 'owner@example.com' }))
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'owner@example.com', admin: undefined, auditor: undefined }),
        expect.objectContaining({ cpnUserId: 'o1' }),
      )
      expect(gitlab.ensureUser).not.toHaveBeenCalledWith(
        expect.objectContaining({ admin: false }),
        expect.anything(),
      )
      expect(gitlab.ensureUser).not.toHaveBeenCalledWith(
        expect.objectContaining({ auditor: false }),
        expect.anything(),
      )
    })

    it('should resolve auditor flags from the multi-path auditor defaults', async () => {
      const project = makeProjectWithDetails({
        members: [
          { user: { id: 'u1', email: 'security@example.com', firstName: 'Secu', lastName: 'User', adminRoleIds: ['security-role-id'] }, roleIds: [] },
          { user: { id: 'u2', email: 'auditor@example.com', firstName: 'Auditor', lastName: 'User', adminRoleIds: ['readonly-role-id'] }, roleIds: [] },
        ],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      datastore.getAdminRolesByOidcGroups.mockResolvedValue([
        { id: 'admin-role-id', oidcGroup: '/console/admin' },
        { id: 'readonly-role-id', oidcGroup: '/console/readonly' },
        { id: 'security-role-id', oidcGroup: '/console/security' },
      ])

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.ensureUser.mockImplementation(async (user) => {
        return makeExpandedUserSchema({
          id: faker.number.int(),
          email: user.email,
          username: user.email.split('@')[0],
          name: user.name,
        })
      })
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(datastore.getAdminRolesByOidcGroups).toHaveBeenCalledWith(['/console/admin', '/console/readonly', '/console/security'])
      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'security@example.com', auditor: true }),
        expect.objectContaining({ cpnUserId: 'u1' }),
      )
      expect(gitlab.ensureUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'auditor@example.com', auditor: true }),
        expect.objectContaining({ cpnUserId: 'u2' }),
      )
    })

    it('should configure repository mirroring if external url is present', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        repositories: [{
          id: 'r1',
          internalRepoName: 'repo-1',
          externalRepoUrl: 'https://github.com/org/repo.git',
          isPrivate: true,
          externalUserName: 'user',
          isInfra: false,
        }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const gitlabRepo = makeProjectSchema({ id: 101, name: 'repo-1', path: 'repo-1', path_with_namespace: 'forge/console/project-1/repo-1' })
      const accessToken = makeAccessTokenExposedSchema({
        name: 'bot',
        scopes: ['read_api'],
        access_level: 40,
      })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getProjectGroup.mockResolvedValue(group)
      gitlab.getProjectToken.mockResolvedValue(undefined)
      gitlab.getGroupRepos.mockReturnValue((async function* () { yield gitlabRepo })())
      gitlab.ensureProjectGroupInternalRepoUrl.mockResolvedValue('https://gitlab.internal/group/repo-1.git')
      gitlab.createMirrorAccessToken.mockResolvedValue(accessToken)
      vault.readTechnReadOnlyCreds.mockResolvedValue(null)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.createMirrorAccessToken).toHaveBeenCalledWith('project-1')
      expect(gitlab.ensureProjectMirrorRepo).toHaveBeenCalledWith('project-1')

      expect(vault.writeGitlabMirrorCreds).toHaveBeenCalledWith(
        'project-1',
        'repo-1',
        expect.objectContaining({
          GIT_INPUT_URL: 'github.com/org/repo.git',
          GIT_OUTPUT_USER: 'bot',
          GIT_OUTPUT_PASSWORD: accessToken.token,
        }),
      )
      expect(vault.writeTechReadOnlyCreds).toHaveBeenCalledWith('project-1', {
        MIRROR_USER: 'bot',
        MIRROR_TOKEN: accessToken.token,
      })
    })

    it('reuses the mirror token when the vault secret is younger than the rotation threshold', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        repositories: [{
          id: 'r1',
          internalRepoName: 'repo-1',
          externalRepoUrl: 'https://github.com/org/repo.git',
          isPrivate: true,
          externalUserName: 'user',
          isInfra: false,
        }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const gitlabRepo = makeProjectSchema({ id: 101, name: 'repo-1', path: 'repo-1', path_with_namespace: 'forge/console/project-1/repo-1' })
      const accessToken = makeAccessTokenExposedSchema({ name: 'bot', scopes: ['read_api'], access_level: 40 })
      const recentSecret = makeVaultSecret({
        data: { MIRROR_USER: accessToken.name, MIRROR_TOKEN: accessToken.token },
        metadata: {
          created_time: faker.date.recent({ days: 30 }).toISOString(),
          custom_metadata: null,
          deletion_time: '',
          destroyed: false,
          version: 1,
        },
      })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getProjectGroup.mockResolvedValue(group)
      gitlab.getProjectToken.mockResolvedValue({ name: accessToken.name, id: 11 })
      gitlab.getGroupRepos.mockReturnValue((async function* () { yield gitlabRepo })())
      gitlab.ensureProjectGroupInternalRepoUrl.mockResolvedValue('https://gitlab.internal/group/repo-1.git')
      gitlab.createMirrorAccessToken.mockResolvedValue(accessToken)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())
      vault.readTechnReadOnlyCreds.mockResolvedValue(recentSecret)

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.revokeProjectToken).not.toHaveBeenCalled()
      expect(gitlab.createMirrorAccessToken).not.toHaveBeenCalled()
    })

    it('proactively rotates the mirror token when the vault secret is older than the rotation threshold', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        repositories: [{
          id: 'r1',
          internalRepoName: 'repo-1',
          externalRepoUrl: 'https://github.com/org/repo.git',
          isPrivate: true,
          externalUserName: 'user',
          isInfra: false,
        }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const gitlabRepo = makeProjectSchema({ id: 101, name: 'repo-1', path: 'repo-1', path_with_namespace: 'forge/console/project-1/repo-1' })
      const accessToken = makeAccessTokenExposedSchema({ name: 'bot', scopes: ['read_api'], access_level: 40 })
      const staleSecret = makeVaultSecret({
        data: { MIRROR_USER: accessToken.name, MIRROR_TOKEN: accessToken.token },
        metadata: {
          // faker.date.past() alone can draw inside the 250-day rotation
          // threshold and silently skip the rotation branch; a birthdate draw
          // aged 1–2 years always lands past it.
          created_time: faker.date.birthdate({ min: 1, max: 2, mode: 'age' }).toISOString(),
          custom_metadata: null,
          deletion_time: '',
          destroyed: false,
          version: 1,
        },
      })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getProjectGroup.mockResolvedValue(group)
      gitlab.getProjectToken.mockResolvedValue({ name: accessToken.name, id: 11 })
      gitlab.getGroupRepos.mockReturnValue((async function* () { yield gitlabRepo })())
      gitlab.ensureProjectGroupInternalRepoUrl.mockResolvedValue('https://gitlab.internal/group/repo-1.git')
      gitlab.createMirrorAccessToken.mockResolvedValue(accessToken)
      gitlab.revokeProjectToken.mockResolvedValue(undefined)
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())
      vault.readTechnReadOnlyCreds.mockResolvedValue(staleSecret)

      datastore.getProject.mockResolvedValue(project)
      await service.handleUpsert({ projectId: project.id })

      expect(gitlab.revokeProjectToken).toHaveBeenCalledWith(group, 11)
      expect(gitlab.createMirrorAccessToken).toHaveBeenCalledWith('project-1')
    })

    it('aborts the rotation without creating a replacement when the revoke fails', async () => {
      const project = makeProjectWithDetails({
        slug: 'project-1',
        repositories: [{
          id: 'r1',
          internalRepoName: 'repo-1',
          externalRepoUrl: 'https://github.com/org/repo.git',
          isPrivate: true,
          externalUserName: 'user',
          isInfra: false,
        }],
      })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      const accessToken = makeAccessTokenExposedSchema({ name: 'bot', scopes: ['read_api'], access_level: 40 })

      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getProjectGroup.mockResolvedValue(group)
      gitlab.getProjectToken.mockResolvedValue({ name: accessToken.name, id: 11 })
      gitlab.getGroupRepos.mockReturnValue((async function* () { yield makeProjectSchema({ id: 101, name: 'repo-1', path: 'repo-1', path_with_namespace: 'forge/console/project-1/repo-1' }) })())
      gitlab.ensureProjectGroupInternalRepoUrl.mockResolvedValue('https://gitlab.internal/group/repo-1.git')
      gitlab.createMirrorAccessToken.mockResolvedValue(accessToken)
      gitlab.revokeProjectToken.mockRejectedValue(new Error('gitlab unavailable'))
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      datastore.getProject.mockResolvedValue(project)
      const result = await service.handleUpsert({ projectId: project.id })

      expect(result.gitlab.status).toBe('KO')
      expect(gitlab.createMirrorAccessToken).not.toHaveBeenCalled()
    })
  })

  describe('handleRepositorySync', () => {
    const payload = {
      projectId: 'p1',
      repositoryId: 'r1',
      syncAllBranches: false,
      branchName: 'main',
    }

    it('should trigger the mirror and report an OK plugin result', async () => {
      datastore.getRepositoryWithProjectSlug.mockResolvedValue({ internalRepoName: 'repo-1', projectSlug: 'project-1' })
      gitlab.triggerMirror.mockResolvedValue(makePipeline())

      const result = await service.handleRepositorySync(payload)

      expect(gitlab.triggerMirror).toHaveBeenCalledWith('project-1', 'repo-1', false, 'main')
      expect(result.gitlab.status).toBe('OK')
    })

    it('should no-op with an OK plugin result when the repository no longer exists', async () => {
      datastore.getRepositoryWithProjectSlug.mockResolvedValue(undefined)

      const result = await service.handleRepositorySync(payload)

      expect(gitlab.triggerMirror).not.toHaveBeenCalled()
      expect(result.gitlab.status).toBe('OK')
    })

    // capturePluginResult swallows the throw so the emitter can merge every listener's
    // outcome; the failure has to surface as a KO result, not as a rejected promise.
    it('should report a KO plugin result when the mirror cannot be triggered', async () => {
      datastore.getRepositoryWithProjectSlug.mockResolvedValue({ internalRepoName: 'repo-1', projectSlug: 'project-1' })
      gitlab.triggerMirror.mockRejectedValue(new Error('Unable to find mirror repository'))

      const result = await service.handleRepositorySync(payload)

      expect(result.gitlab.status).toBe('KO')
      expect(result.gitlab.message).toBe('Unable to find mirror repository')
    })
  })

  describe('handleCron', () => {
    it('should reconcile all projects', async () => {
      const projects = [makeProjectWithDetails({ id: 'p1', slug: 'project-1' })]
      datastore.getAllProjects.mockResolvedValue(projects)

      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([])
      gitlab.getGroupRepos.mockReturnValue((async function* () { })())
      gitlab.ensureProjectMirrorRepo.mockResolvedValue(makeProjectSchema({ id: 1, name: 'mirror', path: 'mirror', path_with_namespace: 'forge/console/project-1/mirror', empty_repo: false }))
      gitlab.ensureMirrorPipelineTriggerToken.mockResolvedValue(makePipelineTriggerToken())

      await service.handleCron()

      expect(datastore.getAllProjects).toHaveBeenCalled()
      expect(gitlab.ensureProjectSubGroup).toHaveBeenCalledWith('project-1')
    })
  })

  describe('handleDelete', () => {
    it('should delete project group from GitLab', async () => {
      const project = makeProjectWithDetails({ slug: 'project-1' })
      const group = makeGroupSchema({ id: 123, name: 'project-1', path: 'project-1', full_path: 'forge/console/project-1', full_name: 'forge/console/project-1', parent_id: 1 })

      gitlab.getGroupByPath.mockResolvedValue(group)
      gitlab.deleteGroup.mockResolvedValue(undefined)

      datastore.getProject.mockResolvedValue(project)
      await service.handleDelete({ projectId: project.id })

      expect(gitlab.getGroupByPath).toHaveBeenCalledWith('forge/project-1')
      expect(gitlab.deleteGroup).toHaveBeenCalledWith(group)
    })

    it('should not throw when project group does not exist', async () => {
      const project = makeProjectWithDetails({ slug: 'project-1' })

      gitlab.getGroupByPath.mockResolvedValue(undefined)

      datastore.getProject.mockResolvedValue(project)
      await expect(service.handleDelete({ projectId: project.id })).resolves.not.toThrow()

      expect(gitlab.deleteGroup).not.toHaveBeenCalled()
    })
  })

  describe('handleAdminRoleUpsert', () => {
    it('should skip roles outside managed group paths', async () => {
      datastore.getAdminRoleWithMembers.mockResolvedValue({ id: 'role-1', oidcGroup: '/other', members: [] })
      await service.handleAdminRoleUpsert(makeAdminRoleEventPayload({ id: 'role-1' }))

      expect(gitlab.ensureUser).not.toHaveBeenCalled()
    })

    it('should flag admin for the admin group and auditor otherwise', async () => {
      datastore.getAdminRoleWithMembers.mockResolvedValue({ id: 'role-1', oidcGroup: '/console/admin', members: [{ id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B' }] })
      await service.handleAdminRoleUpsert(makeAdminRoleEventPayload({ id: 'role-1' }))
      expect(gitlab.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ admin: true }), expect.anything())

      datastore.getAdminRoleWithMembers.mockResolvedValue({ id: 'role-1', oidcGroup: '/console/readonly', members: [{ id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B' }] })
      await service.handleAdminRoleUpsert(makeAdminRoleEventPayload({ id: 'role-1' }))
      expect(gitlab.ensureUser).toHaveBeenLastCalledWith(expect.objectContaining({ auditor: true, admin: undefined }), expect.anything())
    })

    it('should recognize every configured admin group path', async () => {
      vi.mocked(datastore.getAdminPluginConfig).mockResolvedValue('/console/admin,/console/ops')
      try {
        datastore.getAdminRoleWithMembers.mockResolvedValue({ id: 'role-1', oidcGroup: '/console/ops', members: [{ id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B' }] })
        await service.handleAdminRoleUpsert(makeAdminRoleEventPayload({ id: 'role-1' }))
      } finally {
        vi.mocked(datastore.getAdminPluginConfig).mockResolvedValue(undefined)
      }

      expect(gitlab.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ admin: true }), expect.anything())
    })
  })

  describe('handleUpsertZone', () => {
    it('should ensure the zone infra repo and report an OK plugin result', async () => {
      const payload = makeZoneEventPayload()
      datastore.getZoneSlug.mockResolvedValue('zone-1')
      gitlab.ensureInfraGroupRepo.mockResolvedValue(makeProjectSchema({ id: 100 }))

      const result = await service.handleUpsertZone(payload)

      expect(gitlab.ensureInfraGroupRepo).toHaveBeenCalledWith('zone-1')
      expect(result.gitlab.status).toBe('OK')
    })

    it('should report a KO plugin result when the infra repo cannot be ensured', async () => {
      const payload = makeZoneEventPayload()
      datastore.getZoneSlug.mockResolvedValue('zone-1')
      gitlab.ensureInfraGroupRepo.mockRejectedValue(new Error('gitlab down'))

      const result = await service.handleUpsertZone(payload)

      expect(result.gitlab.status).toBe('KO')
      expect(result.gitlab.message).toBe('gitlab down')
    })
  })

  describe('handleDeleteZone', () => {
    it('should delete the zone infra repo and report an OK plugin result', async () => {
      const payload = makeZoneEventPayload()
      datastore.getZoneSlug.mockResolvedValue('zone-1')
      gitlab.deleteInfraGroupRepo.mockResolvedValue(undefined)

      const result = await service.handleDeleteZone(payload)

      expect(gitlab.deleteInfraGroupRepo).toHaveBeenCalledWith('zone-1')
      expect(result.gitlab.status).toBe('OK')
    })

    it('should report a KO plugin result when the infra repo cannot be deleted', async () => {
      const payload = makeZoneEventPayload()
      datastore.getZoneSlug.mockResolvedValue('zone-1')
      gitlab.deleteInfraGroupRepo.mockRejectedValue(new Error('gitlab down'))

      const result = await service.handleDeleteZone(payload)

      expect(result.gitlab.status).toBe('KO')
      expect(result.gitlab.message).toBe('gitlab down')
    })
  })

  describe('handleAdminRoleDelete', () => {
    it('should clear the admin flag on revoke', async () => {
      datastore.getAdminRoleWithMembers.mockResolvedValue({ id: 'role-1', oidcGroup: '/console/admin', members: [{ id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B' }] })
      await service.handleAdminRoleDelete(makeAdminRoleEventPayload({ id: 'role-1' }))

      expect(gitlab.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ admin: false }), expect.anything())
    })

    it('should provision absent GitLab members on revoke', async () => {
      datastore.getAdminRoleWithMembers.mockResolvedValue({ id: 'role-1', oidcGroup: '/console/admin', members: [{ id: 'u1', email: 'ghost@b.c', firstName: 'A', lastName: 'B' }] })
      await service.handleAdminRoleDelete(makeAdminRoleEventPayload({ id: 'role-1' }))

      expect(gitlab.ensureUser).toHaveBeenCalledWith(expect.objectContaining({ admin: false }), expect.anything())
    })
  })

  describe('owner access level', () => {
    it('keeps the owner at Owner level in GitLab when the owner is not a member row', async () => {
      const owner = makeUser()
      const ownerGid = faker.number.int()
      const group = makeGroupSchema()
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([
        makeMemberSchema({ id: ownerGid, email: owner.email, access_level: AccessLevel.OWNER }),
      ])
      gitlab.ensureUser.mockImplementation(async user => makeExpandedUserSchema({
        id: user.email === owner.email ? ownerGid : faker.number.int(),
        email: user.email,
        username: user.email.split('@')[0] ?? user.email,
        name: user.name,
      }))
      const project = makeProjectWithDetails({
        owner,
        roles: [makeProjectRole({ oidcGroup: '/project-1/console/admin' })],
        members: [{ user: makeProjectMemberUser(), roleIds: [] }],
      })
      datastore.getProject.mockResolvedValue(project)

      const result = await service.handleProjectMemberUpsert({ projectId: project.id, userIds: [owner.id] })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.editGroupMember).not.toHaveBeenCalled()
      expect(gitlab.addGroupMember).not.toHaveBeenCalledWith(group, ownerGid, expect.anything())
    })

    it('keeps the owner at Owner level even when the owner is a member row', async () => {
      const owner = makeUser()
      const ownerGid = faker.number.int()
      const adminRole = makeProjectRole({ oidcGroup: '/project-1/console/admin' })
      const group = makeGroupSchema()
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([
        makeMemberSchema({ id: ownerGid, email: owner.email, access_level: AccessLevel.OWNER }),
      ])
      gitlab.ensureUser.mockImplementation(async user => makeExpandedUserSchema({
        id: user.email === owner.email ? ownerGid : faker.number.int(),
        email: user.email,
        username: user.email.split('@')[0] ?? user.email,
        name: user.name,
      }))
      const project = makeProjectWithDetails({
        owner,
        roles: [adminRole],
        members: [{ user: owner, roleIds: [adminRole.id] }],
      })
      datastore.getProject.mockResolvedValue(project)

      const result = await service.handleProjectMemberUpsert({ projectId: project.id, userIds: [owner.id] })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.editGroupMember).not.toHaveBeenCalled()
      expect(gitlab.addGroupMember).not.toHaveBeenCalledWith(group, ownerGid, expect.anything())
    })

    it('raises a GitLab owner level below Owner up to Owner', async () => {
      const owner = makeUser()
      const ownerGid = faker.number.int()
      const adminRole = makeProjectRole({ oidcGroup: '/project-1/console/admin' })
      const group = makeGroupSchema()
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([
        makeMemberSchema({ id: ownerGid, email: owner.email, access_level: AccessLevel.MAINTAINER }),
      ])
      gitlab.ensureUser.mockImplementation(async user => makeExpandedUserSchema({
        id: user.email === owner.email ? ownerGid : faker.number.int(),
        email: user.email,
        username: user.email.split('@')[0] ?? user.email,
        name: user.name,
      }))
      const project = makeProjectWithDetails({
        owner,
        roles: [adminRole],
        members: [{ user: owner, roleIds: [adminRole.id] }],
      })
      datastore.getProject.mockResolvedValue(project)

      const result = await service.handleProjectMemberUpsert({ projectId: project.id, userIds: [owner.id] })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.editGroupMember).toHaveBeenCalledWith(group, ownerGid, AccessLevel.OWNER)
      expect(gitlab.editGroupMember).toHaveBeenCalledTimes(1)
    })

    it('lowers a GitLab owner level above Owner down to Owner', async () => {
      const owner = makeUser()
      const ownerGid = faker.number.int()
      const adminRole = makeProjectRole({ oidcGroup: '/project-1/console/admin' })
      const group = makeGroupSchema()
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([
        makeMemberSchema({ id: ownerGid, email: owner.email, access_level: 60 }),
      ])
      gitlab.ensureUser.mockImplementation(async user => makeExpandedUserSchema({
        id: user.email === owner.email ? ownerGid : faker.number.int(),
        email: user.email,
        username: user.email.split('@')[0] ?? user.email,
        name: user.name,
      }))
      const project = makeProjectWithDetails({
        owner,
        roles: [adminRole],
        members: [{ user: owner, roleIds: [adminRole.id] }],
      })
      datastore.getProject.mockResolvedValue(project)

      const result = await service.handleProjectMemberUpsert({ projectId: project.id, userIds: [owner.id] })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.editGroupMember).toHaveBeenCalledWith(group, ownerGid, AccessLevel.OWNER)
      expect(gitlab.editGroupMember).toHaveBeenCalledTimes(1)
    })

    it('keeps an incoming owner member row with empty roles at Owner level', async () => {
      const owner = makeUser()
      const ownerGid = faker.number.int()
      const group = makeGroupSchema()
      gitlab.ensureProjectSubGroup.mockResolvedValue(group)
      gitlab.getGroupMembers.mockResolvedValue([
        makeMemberSchema({ id: ownerGid, email: owner.email, access_level: AccessLevel.OWNER }),
      ])
      gitlab.ensureUser.mockImplementation(async user => makeExpandedUserSchema({
        id: user.email === owner.email ? ownerGid : faker.number.int(),
        email: user.email,
        username: user.email.split('@')[0] ?? user.email,
        name: user.name,
      }))
      const project = makeProjectWithDetails({
        owner,
        roles: [makeProjectRole({ oidcGroup: '/project-1/console/admin' })],
        members: [{ user: owner, roleIds: [] }],
      })
      datastore.getProject.mockResolvedValue(project)

      const result = await service.handleProjectMemberUpsert({ projectId: project.id, userIds: [owner.id] })

      expect(result.gitlab.status).toBe('OK')
      expect(gitlab.editGroupMember).not.toHaveBeenCalled()
      expect(gitlab.addGroupMember).not.toHaveBeenCalledWith(group, ownerGid, expect.anything())
    })
  })
})
