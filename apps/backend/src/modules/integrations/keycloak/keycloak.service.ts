import type UserRepresentation from '@keycloak/keycloak-admin-client/lib/defs/userRepresentation'
import type { AdminRoleEventPayload, ProjectEventPayload } from '../../core/events/app-events.service'
import type { RequiredPluginResult } from '../../core/plugin/plugin.utils'
import type { AdminRoleWithDetails, ProjectWithDetails, RekeyUserResult, UserWithAdminRoles } from './keycloak-datastore.service'
import type { GroupRepresentationWith, GroupRepresentationWithIdNamePath } from './keycloak.utils'
import { getBaseRoleType, isExternalRoleType, reconcile } from '@cpn-console/shared'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { trace } from '@opentelemetry/api'
import z from 'zod'
import { getErrorResponseStatus } from '../../../utils/http.utils'
import { capturePluginResult } from '../../core/plugin/plugin.utils'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { KeycloakClientService } from './keycloak-client.service'
import { KeycloakDatastoreService } from './keycloak-datastore.service'
import { isAdminRole, isNonEmptyGroupPath, isOwnedProjectGroup, splitGroupPath, toGroupPath, toRoleRelativeGroupPath } from './keycloak.utils'

@Injectable()
export class KeycloakService {
  private readonly logger = new Logger(KeycloakService.name)

  // Rekeys are idempotent per stale id: the in-flight promise is cached so concurrent
  // group adds in the same reconciliation share one DB rekey; only successful rekeys
  // stay cached, misses are retried on the next pass.
  private readonly rekeyCache = new Map<string, Promise<RekeyUserResult | undefined>>()

  constructor(
    @Inject(KeycloakClientService) private readonly keycloak: KeycloakClientService,
    @Inject(KeycloakDatastoreService) private readonly datastore: KeycloakDatastoreService,
  ) {
    this.logger.log('KeycloakService initialized')
  }

  @OnEvent('project.upsert')
  @OnEvent('projectRole.upsert')
  @OnEvent('projectRole.delete')
  @OnEvent('environment.upsert')
  @OnEvent('deployment.upsert')
  @OnEvent('deployment.delete')
  @OnEvent('repository.upsert')
  @OnEvent('repository.delete')
  async handleUpsert(payload: ProjectEventPayload): Promise<RequiredPluginResult<'keycloak'>> {
    return capturePluginResult('keycloak', async () => {
      const project = await this.datastore.getProject(payload.projectId)
      if (!project) {
        this.logger.warn(`project event skipped: project not found (projectId=${payload.projectId})`)
        return
      }
      return this.syncProject(project)
    })
  }

  @StartActiveSpan()
  private async syncProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.log(`Handling a project upsert event for ${project.slug}`)
    await this.ensureProjectGroups([project])
    this.logger.log(`Keycloak sync completed for project ${project.slug}`)
  }

  @OnEvent('project.delete')
  async handleDelete(payload: ProjectEventPayload): Promise<RequiredPluginResult<'keycloak'>> {
    return capturePluginResult('keycloak', async () => {
      const project = await this.datastore.getProject(payload.projectId)
      if (!project) {
        this.logger.warn(`project event skipped: project not found (projectId=${payload.projectId})`)
        return
      }
      return this.cleanupProject(project)
    })
  }

  @StartActiveSpan()
  private async cleanupProject(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    this.logger.log(`Handling a project delete event for ${project.slug}`)
    const group = await this.keycloak.getGroupByPath(`/${project.slug}`)
    if (group?.id) {
      await this.keycloak.deleteGroup(group.id)
    }
    this.logger.log(`Keycloak cleanup completed for project ${project.slug}`)
  }

  @OnEvent('adminRole.upsert')
  async handleAdminRoleUpsert(role: AdminRoleEventPayload): Promise<RequiredPluginResult<'keycloak'>> {
    return capturePluginResult('keycloak', () => this.syncAdminRole(role.id))
  }

  @OnEvent('adminRole.delete')
  async handleAdminRoleDelete(role: AdminRoleEventPayload): Promise<RequiredPluginResult<'keycloak'>> {
    return capturePluginResult('keycloak', () => this.revokeAdminRoleGroup(role))
  }

  @StartActiveSpan()
  private async revokeAdminRoleGroup({ id: roleId }: AdminRoleEventPayload) {
    const span = trace.getActiveSpan()
    span?.setAttribute('admin_role.id', roleId)
    // Emit runs before the deleting transaction, so the intact role row is still
    // readable here — the members list drives the per-user group revocation.
    const roles = await this.datastore.getAllAdminRoles()
    const role = roles.find(({ id }) => id === roleId)
    const roleGroupPath = toGroupPath(role?.oidcGroup ?? null)
    if (!roleGroupPath) return
    const roleGroup = await this.keycloak.getGroupByPath(roleGroupPath)
    if (!roleGroup?.id) {
      this.logger.warn(`Keycloak group not found for deleted admin role (roleId=${roleId}, path=${roleGroupPath})`)
      return
    }
    const members = await this.datastore.getAdminRoleMembers(roleId)
    for (const member of members) {
      await this.maybeRemoveUserFromGroup(member.id, roleGroup.id, roleGroup.name)
    }
  }

  @StartActiveSpan()
  private async syncAdminRole(roleId: string) {
    const span = trace.getActiveSpan()
    span?.setAttribute('admin_role.id', roleId)
    this.logger.log(`Handling an admin role event for ${roleId}`)
    const [roles, users] = await Promise.all([
      this.datastore.getAllAdminRoles(),
      this.datastore.getAllUsersWithAdminRoleIds(),
    ])
    const role = roles.find(({ id }) => id === roleId)
    if (!role) {
      this.logger.warn(`Admin role not found for event (roleId=${roleId})`)
      return
    }
    await this.ensureAdminRoleGroup(role, users)
  }

  // @Cron(CronExpression.EVERY_HOUR)
  @StartActiveSpan()
  async handleCron() {
    const span = trace.getActiveSpan()
    this.logger.log('Starting periodic Keycloak reconciliation')
    const [projects, adminRoles, users] = await Promise.all([
      this.datastore.getAllProjects(),
      this.datastore.getAllAdminRoles(),
      this.datastore.getAllUsersWithAdminRoleIds(),
    ])
    span?.setAttributes({
      'keycloak.projects.count': projects.length,
      'keycloak.admin_roles.count': adminRoles.length,
      'keycloak.users.count': users.length,
    })
    this.logger.debug(`Reconciling Keycloak state (projects=${projects.length}, adminRoles=${adminRoles.length}, users=${users.length})`)
    await Promise.all([
      this.ensureAdminRoleGroups(adminRoles, users),
      this.ensureProjectGroups(projects),
    ])
    await this.purgeOrphanGroups(projects)
    this.logger.log(`Keycloak reconciliation completed (projects=${projects.length}, adminRoles=${adminRoles.length})`)
  }

  @StartActiveSpan()
  private async ensureProjectGroups(projects: ProjectWithDetails[]) {
    const span = trace.getActiveSpan()
    span?.setAttribute('keycloak.projects.count', projects.length)
    this.logger.verbose(`Reconciling Keycloak project groups (${projects.length})`)
    await Promise.all(projects.map(project => this.ensureProjectGroup(project)))
  }

  @StartActiveSpan()
  private async ensureProjectGroup(project: ProjectWithDetails) {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'project.slug': project.slug,
      'project.members.count': project.members.length,
      'project.roles.count': project.roles.length,
      'project.environments.count': project.environments.length,
    })
    this.logger.verbose(`Reconciling Keycloak project group (${project.slug}): members=${project.members.length} roles=${project.roles.length}`)

    const projectGroup = await this.keycloak.ensureGroupByPath(`/${project.slug}`)

    span?.setAttribute('keycloak.project_group.id', projectGroup.id)

    await Promise.all([
      this.ensureProjectGroupMembers(project, projectGroup),
      this.ensureConsoleGroup(project, projectGroup),
    ])
    this.logger.verbose(`Keycloak project group reconciled (${project.slug}): groupId=${projectGroup.id}`)
  }

  @StartActiveSpan()
  private async ensureConsoleGroup(project: ProjectWithDetails, group: GroupRepresentationWith<'id'>) {
    const span = trace.getActiveSpan()
    span?.setAttribute('keycloak.console_group.id', group.id)
    const consoleGroup = await this.keycloak.ensureConsoleGroup(group)
    this.logger.verbose(`Reconciling Keycloak console group (${project.slug}): projectGroupId=${group.id} consoleGroupId=${consoleGroup.id}`)
    await this.ensureRoleGroups(project, consoleGroup)
    await this.ensureOwnerGroup(project, consoleGroup)
    // A deleted role emits only project.upsert and the ensure pass is purely
    // additive: without this purge the role's Keycloak group survives forever.
    await this.purgeOrphanRoleGroups(project, consoleGroup)
  }

  @StartActiveSpan()
  private async ensureAdminRoleGroups(
    adminRoles: AdminRoleWithDetails[],
    users: UserWithAdminRoles[],
  ) {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'keycloak.admin_roles.count': adminRoles.length,
      'keycloak.users.count': users.length,
    })
    const rolesWithOidcGroup = adminRoles.filter(r => isNonEmptyGroupPath(r.oidcGroup) && !isExternalRoleType(r.type))
    span?.setAttribute('keycloak.admin_roles.oidc_group.count', rolesWithOidcGroup.length)
    await Promise.all(rolesWithOidcGroup.map(role => this.ensureAdminRoleGroup(role, users)))
  }

  @StartActiveSpan()
  private async ensureAdminRoleGroup(
    role: AdminRoleWithDetails,
    users: UserWithAdminRoles[],
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('admin_role.id', role.id)
    span?.setAttribute('admin_role.oidc_group.present', isNonEmptyGroupPath(role.oidcGroup))
    const roleGroupPath = toGroupPath(role.oidcGroup)
    if (!roleGroupPath || isExternalRoleType(role.type)) return

    span?.setAttribute('keycloak.group.path', roleGroupPath)
    const roleGroup = await this.keycloak.ensureGroupByPath(roleGroupPath)
    span?.setAttribute('keycloak.group.id', roleGroup.id)

    const groupMembers = await this.keycloak.getGroupMembers(roleGroup.id)

    const desiredUserIds = new Set(
      users
        .filter(u => u.adminRoleIds.includes(role.id))
        .map(u => u.id),
    )
    span?.setAttribute('keycloak.group.members.desired', desiredUserIds.size)

    let addedCount = 0
    let removedCount = 0
    await reconcile({
      current: groupMembers,
      desired: desiredUserIds,
      keyOf: member => member.id,
      add: async (userId) => {
        addedCount++
        await this.maybeAddUserToGroup(userId, roleGroup.id, roleGroup.name)
      },
      remove: async (member) => {
        if (!member.id) {
          throw new Error(`Failed to reconcile Keycloak admin role group (roleId=${role.id})`)
        }
        removedCount++
        await this.maybeRemoveUserFromGroup(member.id, roleGroup.id, roleGroup.name)
      },
    })

    span?.setAttribute('keycloak.group.members.added', addedCount)
    span?.setAttribute('keycloak.group.members.removed', removedCount)
  }

  @StartActiveSpan()
  private async purgeOrphanGroups(projects: ProjectWithDetails[]) {
    const span = trace.getActiveSpan()
    const groups = map(this.keycloak.getAllGroups(), async (group) => {
      return z.object({
        id: z.string(),
        name: z.string(),
        subGroups: z.array(z.object({ name: z.string() })),
      }).parse(group)
    })
    const projectSlugs = new Set(projects.map(p => p.slug))
    this.logger.verbose(`Scanning Keycloak groups for orphan cleanup (projects=${projects.length})`)
    const promises: Promise<void>[] = []
    let purgedCount = 0

    for await (const group of groups) {
      if (!projectSlugs.has(group.name)) {
        if (isOwnedProjectGroup(group)) {
          this.logger.log(`Deleting an orphan Keycloak group (groupId=${group.id}, groupName=${group.name})`)
          purgedCount++
          promises.push(this.keycloak.deleteGroup(group.id))
        }
      }
    }
    span?.setAttribute('purged.count', purgedCount)
    await Promise.all(promises)
    this.logger.log(`Orphan Keycloak group cleanup completed (purged=${purgedCount})`)
  }

  /**
   * Re-keys a console user whose stored id no longer exists in Keycloak:
   * re-resolves by email, moves FK children, swaps User.id. Humans only
   * (bots are not Keycloak-keyed); undefined when nothing changed.
   */
  private reconcileUserId(userId: string): Promise<RekeyUserResult | undefined> {
    let pending = this.rekeyCache.get(userId)
    if (!pending) {
      pending = this.doReconcileUserId(userId).then(
        (result) => {
          if (result) this.rekeyCache.set(userId, Promise.resolve(result))
          else this.rekeyCache.delete(userId)
          return result
        },
        (error) => {
          // A transient Keycloak/DB error must not stay cached as a rejected
          // promise: later calls would rethrow it without retrying the lookup.
          this.rekeyCache.delete(userId)
          throw error
        },
      )
      this.rekeyCache.set(userId, pending)
    }
    return pending
  }

  private async doReconcileUserId(userId: string): Promise<RekeyUserResult | undefined> {
    const stored = await this.datastore.getUserWithChildren(userId)
    if (!stored || stored.type !== 'human') return undefined
    const keycloakUser = await this.keycloak.getUserByEmail(stored.email)
    if (!keycloakUser?.id || keycloakUser.id === stored.id) return undefined
    const rekeyed = await this.datastore.rekeyUser({
      oldId: stored.id,
      newId: keycloakUser.id,
      email: stored.email,
      firstName: stored.firstName,
      lastName: stored.lastName,
      adminRoleIds: stored.adminRoleIds,
    })
    this.logger.warn(`Reconciled a Keycloak user id change (email=${stored.email}, oldId=${stored.id}, newId=${keycloakUser.id})`)
    return rekeyed
  }

  // In-memory counterpart of the DB rekey: subsequent desired-member sets in the
  // same reconciliation must use the new id, not the stale stored one.
  private applyRekeyToProject(project: ProjectWithDetails, oldId: string, newId: string) {
    if (project.ownerId === oldId) (project as { ownerId: string }).ownerId = newId
    for (const member of project.members) {
      if (member.user.id === oldId) (member.user as { id: string }).id = newId
    }
  }

  private async maybeAddUserToGroup(userId: string, groupId: string, groupName: string, project?: ProjectWithDetails) {
    try {
      await this.keycloak.addUserToGroup(userId, groupId)
      this.logger.log(`Added user to Keycloak group: userId=${userId} groupId=${groupId} groupName=${groupName}`)
    } catch (e) {
      const status = getErrorResponseStatus(e)
      if (status === 404) {
        const rekeyed = await this.reconcileUserId(userId)
        if (rekeyed) {
          // Keep the new id as the desired identity for every membership of the
          // same reconciliation, not just this group: later desired sets read the
          // in-memory project, so rekey it in place.
          if (project) this.applyRekeyToProject(project, userId, rekeyed.id)
          await this.keycloak.addUserToGroup(rekeyed.id, groupId)
          this.logger.log(`Added re-keyed user to Keycloak group: userId=${rekeyed.id} groupId=${groupId} groupName=${groupName}`)
          return
        }
        this.logger.warn(`User not found in Keycloak, skipping addition: userId=${userId} groupId=${groupId} groupName=${groupName}`)
      } else if (status === 409) {
        this.logger.verbose(`User already a member of Keycloak group: userId=${userId} groupId=${groupId} groupName=${groupName}`)
      } else {
        throw e
      }
    }
  }

  private async maybeRemoveUserFromGroup(userId: string, groupId: string, groupName: string) {
    try {
      await this.keycloak.removeUserFromGroup(userId, groupId)
      this.logger.log(`Removed user from Keycloak group: userId=${userId} groupId=${groupId} groupName=${groupName}`)
    } catch (e) {
      if (getErrorResponseStatus(e) === 404) {
        // Removal ids come from Keycloak's live member list, not stored ids: a 404
        // here means not-a-member, never a re-attributed id — skip, do not re-key.
        this.logger.warn(`User not found in Keycloak, skipping removal: userId=${userId} groupId=${groupId} groupName=${groupName}`)
      } else {
        throw e
      }
    }
  }

  @StartActiveSpan()
  private async ensureProjectGroupMembers(
    project: ProjectWithDetails,
    group: GroupRepresentationWith<'id' | 'name'>,
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('keycloak.group.id', group.id)

    const groupMembers = await this.keycloak.getGroupMembers(group.id)
    const desiredUserIds = new Set([project.ownerId, ...project.members.map(m => m.user.id)])

    span?.setAttribute('keycloak.group.members.current', groupMembers.length)
    span?.setAttribute('keycloak.group.members.desired', desiredUserIds.size)

    let addedCount = 0
    let removedCount = 0
    await reconcile({
      current: groupMembers,
      desired: desiredUserIds,
      keyOf: member => member.id,
      add: async (userId) => {
        addedCount++
        await this.maybeAddUserToGroup(userId, group.id, group.name, project)
      },
      remove: async (member) => {
        if (!member.id) {
          throw new Error(`Failed to reconcile Keycloak group for project ${project.slug}`)
        }
        removedCount++
        await this.maybeRemoveUserFromGroup(member.id, group.id, group.name)
      },
    })

    span?.setAttribute('keycloak.group.members.added', addedCount)
    span?.setAttribute('keycloak.group.members.removed', removedCount)
  }

  @StartActiveSpan()
  private async ensureRoleGroups(
    project: ProjectWithDetails,
    group: GroupRepresentationWithIdNamePath,
  ) {
    const span = trace.getActiveSpan()
    span?.setAttributes({
      'project.slug': project.slug,
      'keycloak.group.id': group.id,
      'project.roles.count': project.roles.length,
    })

    const rolesWithOidcGroup = project.roles.filter(r => isNonEmptyGroupPath(r.oidcGroup))
    span?.setAttribute('project.roles.oidc_group.count', rolesWithOidcGroup.length)

    await Promise.all(rolesWithOidcGroup.map(role => this.ensureRoleGroup(project, role, group)))
  }

  @StartActiveSpan()
  private async ensureOwnerGroup(
    project: ProjectWithDetails,
    consoleGroup: GroupRepresentationWithIdNamePath,
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    const ownerGroup = await this.keycloak.ensureRoleGroup(consoleGroup, '/owner')
    span?.setAttribute('keycloak.group.id', ownerGroup.id)
    const groupMembers = await this.keycloak.getGroupMembers(ownerGroup.id)
    // A custom role can map to /console/owner: reconcile must not purge its holders.
    const ownerPath = `${consoleGroup.path}/owner`
    const holders = project.members
      .filter(m => project.roles.some(r => r.oidcGroup === ownerPath && m.roleIds.includes(r.id)))
      .map(m => m.user.id)
    await reconcile({
      current: groupMembers,
      desired: new Set([project.ownerId]),
      keep: new Set(holders),
      keyOf: member => member.id,
      add: async (userId) => {
        await this.maybeAddUserToGroup(userId, ownerGroup.id, ownerGroup.name, project)
      },
      remove: async (member) => {
        if (!member.id) {
          throw new Error(`Failed to reconcile the virtual owner group for project ${project.slug}`)
        }
        await this.maybeRemoveUserFromGroup(member.id, ownerGroup.id, ownerGroup.name)
      },
    })
  }

  // Keycloak has no find-children-by-path read: a candidate is deleted only
  // when getGroupByPath resolves it to the same id, proving it was
  // console-created for a role; foreign groups stay untouched. A nested role
  // path keeps every ancestor segment alive.
  @StartActiveSpan()
  private async purgeOrphanRoleGroups(
    project: ProjectWithDetails,
    consoleGroup: GroupRepresentationWithIdNamePath,
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('keycloak.group.id', consoleGroup.id)

    const desiredRelativePaths = new Set(
      project.roles
        .filter(r => isNonEmptyGroupPath(r.oidcGroup))
        .map(r => toRoleRelativeGroupPath(r, consoleGroup)),
    )
    desiredRelativePaths.add('/owner')
    span?.setAttribute('keycloak.role_groups.desired', desiredRelativePaths.size)

    const protectedPaths = new Set(
      [...desiredRelativePaths].flatMap((path) => {
        const segments = path.split('/').filter(Boolean)
        return segments.map((_segment, i) => `${consoleGroup.path}/${segments.slice(0, i + 1).join('/')}`)
      }),
    )

    await this.purgeOrphanRoleGroupChildren(project, consoleGroup.id, consoleGroup.path, protectedPaths)
  }

  // Deletes console-created children of parentGroup that no protected path
  // claims, recursing into kept children so nested orphans are pruned too.
  // Protected paths are console-absolute so every recursion level compares
  // childPath in the same frame.
  private async purgeOrphanRoleGroupChildren(
    project: ProjectWithDetails,
    parentId: string,
    parentPath: string,
    protectedPaths: Set<string>,
  ) {
    const span = trace.getActiveSpan()
    for await (const child of this.keycloak.getSubGroups(parentId)) {
      if (!isNonEmptyGroupPath(child.id) || !isNonEmptyGroupPath(child.name)) continue
      const childPath = child.path ?? `${parentPath}/${child.name}`
      if (protectedPaths.has(childPath)) {
        await this.purgeOrphanRoleGroupChildren(project, child.id, childPath, protectedPaths)
        continue
      }
      const resolved = await this.keycloak.getGroupByPath(childPath)
      if (!resolved || resolved.id !== child.id) continue
      span?.addEvent('purge.orphan.role_group', { 'keycloak.group.path': childPath })
      this.logger.log(`Deleting an orphan Keycloak role group (projectSlug=${project.slug}, path=${childPath}, groupId=${child.id})`)
      await this.keycloak.deleteGroup(child.id)
    }
  }

  @StartActiveSpan()
  private async ensureRoleGroup(
    project: ProjectWithDetails,
    role: ProjectWithDetails['roles'][number],
    group: GroupRepresentationWithIdNamePath,
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('role.id', role.id)
    span?.setAttribute('role.type', role.type)
    span?.setAttribute('role.oidc_group.present', isNonEmptyGroupPath(role.oidcGroup))
    if (!isNonEmptyGroupPath(role.oidcGroup)) return

    span?.setAttribute('role.oidc_group.depth', splitGroupPath(role.oidcGroup).length)

    const relativeOidcGroup = toRoleRelativeGroupPath(role, group)
    const roleGroup = await this.keycloak.ensureRoleGroup(group, relativeOidcGroup)
    span?.setAttribute('keycloak.group.id', roleGroup.id)
    span?.setAttribute('keycloak.group.path', roleGroup.path)

    const groupMembers = await this.keycloak.getGroupMembers(roleGroup.id)
    span?.setAttribute('keycloak.group.members.current', groupMembers.length)

    switch (getBaseRoleType(role.type)) {
      case 'managed':
        await this.syncRoleGroupMembers(project, role, roleGroup, groupMembers)
        break
      case 'external':
        await this.ensureRoleGroupMembers(project, role, roleGroup, groupMembers)
        break
      case 'global':
        await this.ensureRoleGroupMembers(project, role, roleGroup, groupMembers)
        break
      default:
        throw new Error(`Unknown role type ${role.type}`)
    }
  }

  @StartActiveSpan()
  private async ensureRoleGroupMembers(
    project: ProjectWithDetails,
    role: ProjectWithDetails['roles'][number],
    group: GroupRepresentationWithIdNamePath,
    members: UserRepresentation[],
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('role.id', role.id)
    span?.setAttribute('role.type', role.type)
    span?.setAttribute('keycloak.group.id', group.id)
    span?.setAttribute('keycloak.group.members.current', members.length)

    const desiredMemberIds = project.members
      .filter(m => m.roleIds.includes(role.id))
      .map(m => m.user.id)

    span?.setAttribute('keycloak.group.members.desired', desiredMemberIds.length)

    let addedCount = 0
    await Promise.all(project.members.map(async (member) => {
      if (!members.some(m => m.id === member.user.id) && member.roleIds.includes(role.id)) {
        addedCount++
        await this.maybeAddUserToGroup(member.user.id, group.id, group.name, project)
      }
    }))

    // Managed roles only: the orphan purge would evict the owner otherwise.
    // maybeAddUserToGroup tolerates 409, so no membership pre-check is needed.
    if (isAdminRole(project, role)) {
      addedCount++
      await this.maybeAddUserToGroup(project.ownerId, group.id, group.name, project)
    }

    span?.setAttribute('keycloak.group.members.added', addedCount)
  }

  @StartActiveSpan()
  private async syncRoleGroupMembers(
    project: ProjectWithDetails,
    role: ProjectWithDetails['roles'][number],
    group: GroupRepresentationWithIdNamePath,
    members: UserRepresentation[],
  ) {
    const span = trace.getActiveSpan()
    span?.setAttribute('project.slug', project.slug)
    span?.setAttribute('role.id', role.id)
    span?.setAttribute('keycloak.group.members.current', members.length)

    const desiredUserIds = new Set(project.members
      .filter(m => m.roleIds.includes(role.id))
      .map(m => m.user.id))
    if (isAdminRole(project, role)) desiredUserIds.add(project.ownerId)
    let addedCount = 0
    let removedCount = 0
    // Holders of a sibling role mapped to the same group keep access
    // even when this role is withdrawn (single group, several roles).
    const siblingKeep = project.members
      .filter(m => m.user.id !== project.ownerId
        && project.roles.some(r => r.oidcGroup === role.oidcGroup && m.roleIds.includes(r.id)))
      .map(m => m.user.id)
    await reconcile({
      current: members,
      desired: desiredUserIds,
      keep: new Set([project.ownerId, ...siblingKeep]),
      keyOf: member => member.id,
      add: async (userId) => {
        addedCount++
        await this.maybeAddUserToGroup(userId, group.id, group.name, project)
      },
      remove: async (member) => {
        if (!member.id) {
          throw new Error(`Failed to create or retrieve role group for ${role.oidcGroup}`)
        }
        removedCount++
        await this.maybeRemoveUserFromGroup(member.id, group.id, group.name)
      },
    })

    span?.setAttribute('keycloak.group.members.added', addedCount)
    span?.setAttribute('keycloak.group.members.removed', removedCount)
  }
}

async function* map<T, U>(
  iterable: AsyncIterable<T>,
  mapper: (value: T, index: number) => U | Promise<U>,
): AsyncIterable<U> {
  let index = 0
  for await (const value of iterable) {
    yield await mapper(value, index++)
  }
}
