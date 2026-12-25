import type { INestApplication, Type } from '@nestjs/common'
import type { OpenAPIObject } from '@nestjs/swagger'
import type { ProjectPolicyConfig } from '../modules/infrastructure/permission/project/project.policy'
import type { PolicyContext } from '../modules/infrastructure/permission/user/user-policy.service'
import { GUARDS_METADATA, METHOD_METADATA } from '@nestjs/common/constants'
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core'
import { DECORATORS } from '@nestjs/swagger/dist/constants'
import { ProjectGuard } from '../modules/infrastructure/permission/project/project.guard'
import { ProjectPermissionPolicy } from '../modules/infrastructure/permission/project/project.policy'
import { UserPermissionPolicy } from '../modules/infrastructure/permission/user/user-policy.service'
import { UserGuard } from '../modules/infrastructure/permission/user/user.guard'

type PolicyHandler = ReturnType<PolicyContext['getHandler']>

export interface RouteAccess extends ProjectPolicyConfig {
  authenticated: boolean
}

const httpMethods = ['get', 'post', 'put', 'patch', 'delete'] as const

const reflector = new Reflector()
const userPolicy = new UserPermissionPolicy(reflector)
const projectPolicy = new ProjectPermissionPolicy(reflector)

// Reads the policies the guards enforce, and only for the guards the route
// uses: a permission decorator without its guard protects nothing.
export function readRouteAccess(context: PolicyContext): RouteAccess {
  const guards = reflector.getAllAndMerge<unknown[]>(GUARDS_METADATA, [context.getClass(), context.getHandler()])
  const access: RouteAccess = {
    authenticated: false,
    adminPermissions: [],
    userTypes: [],
    projectPermissions: [],
    projectStatuses: [],
    projectAccess: false,
  }
  if (guards.includes(ProjectGuard)) {
    // ProjectGuard ignores the admin permissions of its policy
    Object.assign(access, projectPolicy.build(context), { authenticated: true, adminPermissions: [] })
  }
  if (guards.includes(UserGuard)) {
    Object.assign(access, userPolicy.build(context), { authenticated: true })
  }
  return access
}

function readOperationId(controller: Type, methodName: string, handler: PolicyHandler): string {
  const operation = reflector.get<{ operationId?: string } | undefined>(DECORATORS.API_OPERATION, handler)
  return operation?.operationId ?? `${controller.name}_${methodName}`
}

function isClass(token: unknown): token is Type {
  return typeof token === 'function' && token.prototype !== undefined
}

export function collectRouteAccess(app: Pick<INestApplication, 'get'>): Map<string, RouteAccess> {
  const scanner = new MetadataScanner()
  const accessByOperationId = new Map<string, RouteAccess>()
  for (const module of app.get(ModulesContainer).values()) {
    for (const controller of module.controllers.keys()) {
      if (!isClass(controller)) continue
      for (const methodName of scanner.getAllMethodNames(controller.prototype)) {
        const handler = controller.prototype[methodName]
        if (reflector.get(METHOD_METADATA, handler) === undefined) continue
        const access = readRouteAccess({ getClass: () => controller, getHandler: () => handler })
        accessByOperationId.set(readOperationId(controller, methodName, handler), access)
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
  const requirements: string[] = []
  if (access.userTypes.length) requirements.push(`- Type d'utilisateur : ${codeList(access.userTypes)}`)
  if (access.adminPermissions.length) requirements.push(`- Permissions administrateur : ${codeList(access.adminPermissions)}`)
  if (access.projectAccess) requirements.push('- Être membre du projet, ou administrateur de la plateforme')
  if (access.projectPermissions.length) requirements.push(`- Permissions sur le projet, ou droit administrateur équivalent : ${codeList(access.projectPermissions)}`)
  if (access.projectStatuses.length) requirements.push(`- Statut du projet : ${codeList(access.projectStatuses)}`)
  if (access.projectLocked !== undefined) requirements.push(`- Projet ${access.projectLocked ? 'verrouillé' : 'non verrouillé'}`)
  const summary = '**Accès** : authentification requise.'
  return requirements.length ? `${summary}\n\n${requirements.join('\n')}` : summary
}

// Appends the access requirements to each description, and opens in the
// document exactly the routes no guard protects.
export function applyAccess(document: OpenAPIObject, accessByOperationId: Map<string, RouteAccess>): void {
  for (const pathItem of Object.values(document.paths)) {
    for (const method of httpMethods) {
      const operation = pathItem[method]
      if (!operation?.operationId) continue
      const access = accessByOperationId.get(operation.operationId)
      if (!access) continue
      operation.description = [operation.description, describeAccess(access)].filter(Boolean).join('\n\n')
      if (access.authenticated) delete operation.security
      else operation.security = []
    }
  }
}
