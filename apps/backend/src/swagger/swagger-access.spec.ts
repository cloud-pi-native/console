import type { Type } from '@nestjs/common'
import type { RouteAccess } from './swagger-access'
import { describe, expect, it } from 'vitest'
import { DeploymentController } from '../modules/core/deployment/deployment.controller'
import { ProjectController } from '../modules/core/project/project.controller'
import { RepositoryController } from '../modules/core/repository/repository.controller'
import { UserTokensController } from '../modules/core/user-tokens/user-tokens.controller'
import { ZoneController } from '../modules/core/zone/zone.controller'
import { applyAccess, describeAccess, readRouteAccess } from './swagger-access'

const publicAccess: RouteAccess = {
  authenticated: false,
  adminPermissions: [],
  userTypes: [],
  projectPermissions: [],
  projectStatuses: [],
  projectAccess: false,
}

function accessOf<T>(controller: Type<T>, methodName: keyof T & string) {
  return readRouteAccess({ getClass: () => controller, getHandler: () => controller.prototype[methodName] })
}

describe('readRouteAccess', () => {
  it('should see a route without guard as public', () => {
    expect(accessOf(ZoneController, 'list')).toEqual(publicAccess)
  })

  it('should read the user policy of a guarded method', () => {
    expect(accessOf(ZoneController, 'create')).toEqual({
      ...publicAccess,
      authenticated: true,
      adminPermissions: ['ManageZones'],
      userTypes: ['human'],
    })
  })

  it('should read the guard and requirements declared on the controller', () => {
    expect(accessOf(UserTokensController, 'list')).toEqual({ ...publicAccess, authenticated: true, userTypes: ['human'] })
  })

  it('should read the project policy', () => {
    expect(accessOf(RepositoryController, 'create')).toEqual({
      authenticated: true,
      adminPermissions: [],
      userTypes: ['human'],
      projectPermissions: ['ManageRepositories'],
      projectStatuses: ['initializing', 'created', 'failed', 'warning'],
      projectLocked: false,
      projectAccess: false,
    })
    expect(accessOf(ProjectController, 'get').projectAccess).toBe(true)
  })

  it('should leave out the admin permissions ProjectGuard does not enforce', () => {
    const access = accessOf(DeploymentController, 'list')

    expect(access.projectPermissions).toEqual(['ListDeployments'])
    expect(access.adminPermissions).toEqual([])
  })
})

describe('describeAccess', () => {
  it('should list every requirement', () => {
    expect(describeAccess({
      authenticated: true,
      adminPermissions: ['ManageZones'],
      userTypes: ['human'],
      projectPermissions: ['ManageMembers'],
      projectStatuses: ['created'],
      projectLocked: false,
      projectAccess: true,
    })).toBe([
      '**Accès** : authentification requise.',
      '',
      '- Type d\'utilisateur : `human`',
      '- Permissions administrateur : `ManageZones`',
      '- Être membre du projet, ou administrateur de la plateforme',
      '- Permissions sur le projet, ou droit administrateur équivalent : `ManageMembers`',
      '- Statut du projet : `created`',
      '- Projet non verrouillé',
    ].join('\n'))
  })
})

describe('applyAccess', () => {
  it('should follow the guards over the declared security and keep the description', () => {
    const document = {
      openapi: '3.0.0',
      info: { title: 'test', version: '1' },
      paths: {
        '/open': { get: { operationId: 'open', description: 'Ouverte.', responses: {} } },
        '/guarded': { get: { operationId: 'guarded', security: [], responses: {} } },
      },
    }

    applyAccess(document, new Map([
      ['open', publicAccess],
      ['guarded', { ...publicAccess, authenticated: true }],
    ]))

    expect(document.paths['/open'].get).toMatchObject({
      description: 'Ouverte.\n\n**Accès** : public, sans authentification.',
      security: [],
    })
    expect(document.paths['/guarded'].get).not.toHaveProperty('security')
  })
})
