import type { OpenAPIObject } from '@nestjs/swagger'
import type { RouteAccess } from './swagger-access'
import { Test } from '@nestjs/testing'
import { describe, expect, it } from 'vitest'
import { ZoneController } from './modules/core/zone/zone.controller'
import { ZoneService } from './modules/core/zone/zone.service'
import { UserGuard } from './modules/infrastructure/permission/user/user.guard'
import { applyAccess, collectRouteAccess, describeAccess, readRouteAccess } from './swagger-access'

const publicAccess: RouteAccess = {
  authenticated: false,
  adminPermissions: [],
  projectPermissions: [],
  userTypes: [],
  projectStatuses: [],
  projectAccess: false,
}

describe('readRouteAccess', () => {
  it('sees a route without guard as public', () => {
    expect(readRouteAccess(ZoneController.prototype.list, ZoneController)).toEqual(publicAccess)
  })

  it('reads the guard and permission decorators', () => {
    expect(readRouteAccess(ZoneController.prototype.create, ZoneController)).toEqual({
      ...publicAccess,
      authenticated: true,
      adminPermissions: ['ManageZones'],
      userTypes: ['human'],
    })
  })
})

describe('collectRouteAccess', () => {
  it('keys the access of every controller route by its Swagger operationId', async () => {
    const module = await Test.createTestingModule({
      controllers: [ZoneController],
      providers: [{ provide: ZoneService, useValue: {} }],
    }).overrideGuard(UserGuard).useValue({ canActivate: () => true }).compile()

    const access = collectRouteAccess(module)
    expect([...access.keys()].sort()).toEqual(['ZoneController_create', 'ZoneController_delete', 'ZoneController_list', 'ZoneController_update'])
    expect(access.get('ZoneController_list')).toEqual(publicAccess)
  })
})

describe('describeAccess', () => {
  it('describes a public route', () => {
    expect(describeAccess(publicAccess)).toBe('**Accès** : public, sans authentification.')
  })

  it('lists every requirement of a project route', () => {
    expect(describeAccess({
      ...publicAccess,
      authenticated: true,
      projectPermissions: ['ManageEnvironments'],
      projectStatuses: ['created', 'failed'],
      projectLocked: false,
      projectAccess: true,
    })).toBe([
      '**Accès** : authentification requise (jeton DSO ou jeton Keycloak).',
      '- Être membre du projet (ou administrateur de la plateforme)',
      '- Permissions sur le projet : `ManageEnvironments`',
      '- Statut du projet : `created`, `failed`',
      '- Projet non verrouillé',
    ].join('\n'))
  })
})

describe('applyAccess', () => {
  it('appends access to descriptions and lifts security on public routes', () => {
    const document = {
      openapi: '3.0.0',
      info: { title: 'test', version: '1' },
      paths: {
        '/api/v1/zones': {
          get: { operationId: 'ZoneController_list', description: 'Get all zones.', responses: {} },
          post: { operationId: 'ZoneController_create', responses: {} },
        },
      },
    } as OpenAPIObject
    applyAccess(document, new Map([
      ['ZoneController_list', publicAccess],
      ['ZoneController_create', { ...publicAccess, authenticated: true, adminPermissions: ['ManageZones'] }],
    ]))

    const { get, post } = document.paths['/api/v1/zones']
    expect(get?.description).toBe('Get all zones.\n\n**Accès** : public, sans authentification.')
    expect(get?.security).toEqual([])
    expect(post?.description).toContain('Permissions administrateur : `ManageZones`')
    expect(post?.security).toBeUndefined()
  })
})
