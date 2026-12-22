import type KcAdminClient from '@keycloak/keycloak-admin-client'
import type { ConfigType } from '@nestjs/config'
import type { keycloakConfigFactory } from '../../../config/keycloak.config'
import type { KeycloakError } from './keycloak-error'
import { describe, expect, it, vi } from 'vitest'
import { assertNever } from '../../infrastructure/errors/exhaustive'
import { KeycloakClientService } from './keycloak-client.service'
import { KeycloakAuthConfigError, KeycloakGroupCollisionError, KeycloakGroupNotFoundError, KeycloakGroupPathInvalidError, KeycloakGroupReconcileError, KeycloakRoleGroupInvalidError, KeycloakRoleTypeInvalidError } from './keycloak-error'

describe('keycloakError', () => {
  const config = {} as ConfigType<typeof keycloakConfigFactory>
  const client = {
    groups: {
      create: vi.fn(async () => undefined),
      find: vi.fn(async () => []),
    },
  } as unknown as KcAdminClient
  const service = new KeycloakClientService(config, client)

  it('should raise a keycloakGroupNotFoundError with a 404 status when a created group cannot be fetched back', async () => {
    await expect(service.ensureGroup('myproject')).rejects.toBeInstanceOf(KeycloakGroupNotFoundError)
    await expect(service.ensureGroup('myproject')).rejects.toMatchObject({
      status: 404,
      name: 'KeycloakGroupNotFoundError',
      operation: 'ensureGroup',
    })
  })

  it('should raise a keycloakGroupPathInvalidError with a 502 status when the group path is invalid', async () => {
    await expect(service.ensureGroupByPath('')).rejects.toBeInstanceOf(KeycloakGroupPathInvalidError)
    await expect(service.ensureGroupByPath('')).rejects.toMatchObject({ status: 502, name: 'KeycloakGroupPathInvalidError', operation: 'ensureGroupByPath' })
  })

  it('should raise a keycloakRoleGroupInvalidError with a 502 status when the role oidcGroup is invalid', async () => {
    await expect(service.ensureRoleGroup({ id: 'console-group-id' }, '')).rejects.toBeInstanceOf(KeycloakRoleGroupInvalidError)
    await expect(service.ensureRoleGroup({ id: 'console-group-id' }, '')).rejects.toMatchObject({ status: 502, name: 'KeycloakRoleGroupInvalidError', operation: 'ensureRoleGroup' })
  })

  it('should raise a keycloakAuthConfigError with a 502 status when the admin client returns no token pair', async () => {
    const authError = new KeycloakAuthConfigError('Keycloak Admin Client authentication returned no token pair', 'authenticate')

    expect(authError.status).toBe(502)
    expect(authError.operation).toBe('authenticate')
  })

  it('should keep the error set exhaustive and deterministic', () => {
    function statusOf(error: KeycloakError): number {
      if (error instanceof KeycloakGroupNotFoundError) return error.getStatus()
      if (error instanceof KeycloakGroupCollisionError) return error.getStatus()
      if (error instanceof KeycloakGroupPathInvalidError) return error.getStatus()
      if (error instanceof KeycloakRoleGroupInvalidError) return error.getStatus()
      if (error instanceof KeycloakGroupReconcileError) return error.getStatus()
      if (error instanceof KeycloakRoleTypeInvalidError) return error.getStatus()
      if (error instanceof KeycloakAuthConfigError) return error.getStatus()
      return assertNever(error)
    }

    const errors: KeycloakError[] = [
      new KeycloakGroupNotFoundError('Keycloak group "g" could not be fetched back after creation', 'ensureGroup'),
      new KeycloakGroupCollisionError('Keycloak group creation collided with a concurrent creation', 'ensureGroup', new Error('409')),
      new KeycloakGroupPathInvalidError('Invalid group path: "/"', 'ensureGroupByPath'),
      new KeycloakRoleGroupInvalidError('Invalid oidcGroup for project role: ""', 'ensureRoleGroup'),
      new KeycloakGroupReconcileError('Failed to reconcile Keycloak group', 'ensureProjectGroupMembers'),
      new KeycloakRoleTypeInvalidError('Unknown role type admin', 'ensureRoleGroup'),
      new KeycloakAuthConfigError('Keycloak Admin Client authentication returned no token pair', 'authenticate'),
    ]

    expect(errors.map(statusOf)).toEqual([404, 409, 502, 502, 502, 502, 502])
  })
})
