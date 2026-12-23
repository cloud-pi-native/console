import type { INestApplication, Type } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import { GUARDS_METADATA, METHOD_METADATA } from '@nestjs/common/constants'
import { ModulesContainer } from '@nestjs/core'
import { PROJECT_ACCESS_KEY } from './modules/infrastructure/permission/project/project-access.decorator'
import { PROJECT_LOCKED_KEY } from './modules/infrastructure/permission/project/project-locked.decorator'
import { PROJECT_PERMISSION_KEY } from './modules/infrastructure/permission/project/project-permission.decorator'
import { PROJECT_STATUS_KEY } from './modules/infrastructure/permission/project/project-status.decorator'
import { ProjectGuard } from './modules/infrastructure/permission/project/project.guard'
import { ADMIN_PERMISSIONS_KEY } from './modules/infrastructure/permission/user/user-admin-permission.decorator'
import { USER_TYPES_KEY } from './modules/infrastructure/permission/user/user-type.decorator'
import { UserGuard } from './modules/infrastructure/permission/user/user.guard'

// What a route requires from its caller, read from the guard and permission
// decorators of its controller method (method metadata overrides the class).
export interface RouteAccess {
  authenticated: boolean
  adminPermissions: string[]
  projectPermissions: string[]
  userTypes: string[]
  projectStatuses: string[]
  projectLocked?: boolean
  projectAccess: boolean
}

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>

function readMetadata<T>(key: string, handler: object, controller: object): T | undefined {
  return Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, controller)
}

export function readRouteAccess(handler: object, controller: object): RouteAccess {
  const guards: unknown[] = [
    ...(Reflect.getMetadata(GUARDS_METADATA, controller) ?? []),
    ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? []),
  ]
  const usesUserGuard = guards.includes(UserGuard)
  return {
    authenticated: usesUserGuard || guards.includes(ProjectGuard),
    // ProjectGuard does not check admin permissions on their own
    adminPermissions: usesUserGuard ? readMetadata<string[]>(ADMIN_PERMISSIONS_KEY, handler, controller) ?? [] : [],
    projectPermissions: readMetadata<string[]>(PROJECT_PERMISSION_KEY, handler, controller) ?? [],
    userTypes: readMetadata<string[]>(USER_TYPES_KEY, handler, controller) ?? [],
    projectStatuses: readMetadata<string[]>(PROJECT_STATUS_KEY, handler, controller) ?? [],
    projectLocked: readMetadata<boolean>(PROJECT_LOCKED_KEY, handler, controller),
    projectAccess: readMetadata<boolean>(PROJECT_ACCESS_KEY, handler, controller) ?? false,
  }
}

// operationId ("<Controller>_<method>", as @nestjs/swagger names them) -> access
export function collectRouteAccess(app: Pick<INestApplication, 'get'>): Map<string, RouteAccess> {
  const accessByOperationId = new Map<string, RouteAccess>()
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as Type | undefined
      if (!controller?.prototype) continue
      const prototype = controller.prototype as Record<string, unknown>
      for (const methodName of Object.getOwnPropertyNames(prototype)) {
        const handler = prototype[methodName]
        if (methodName === 'constructor' || typeof handler !== 'function') continue
        if (Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue
        accessByOperationId.set(`${controller.name}_${methodName}`, readRouteAccess(handler, controller))
      }
    }
  }
  return accessByOperationId
}

function codeList(values: string[]): string {
  return values.map(value => `\`${value}\``).join(', ')
}

export function describeAccess(access: RouteAccess): string {
  if (!access.authenticated) return '**Accès** : public, sans authentification.'
  const lines = ['**Accès** : authentification requise (jeton DSO ou jeton Keycloak).']
  if (access.userTypes.length) lines.push(`- Type d'utilisateur : ${codeList(access.userTypes)}`)
  if (access.adminPermissions.length) lines.push(`- Permissions administrateur : ${codeList(access.adminPermissions)}`)
  if (access.projectAccess) lines.push('- Être membre du projet (ou administrateur de la plateforme)')
  if (access.projectPermissions.length) lines.push(`- Permissions sur le projet : ${codeList(access.projectPermissions)}`)
  if (access.projectStatuses.length) lines.push(`- Statut du projet : ${codeList(access.projectStatuses)}`)
  if (access.projectLocked !== undefined) lines.push(`- Projet ${access.projectLocked ? 'verrouillé' : 'non verrouillé'}`)
  return lines.join('\n')
}

// Appends the access requirements to each operation description, and marks the
// public operations as needing no credential.
export function applyAccess(document: OpenAPIObject, accessByOperationId: Map<string, RouteAccess>): void {
  for (const pathItem of Object.values(document.paths)) {
    for (const operation of Object.values(pathItem) as Operation[]) {
      const access = operation?.operationId ? accessByOperationId.get(operation.operationId) : undefined
      if (!access) continue
      operation.description = [operation.description, describeAccess(access)].filter(Boolean).join('\n\n')
      if (!access.authenticated) operation.security = []
    }
  }
}
