import type { TestingModule } from '@nestjs/testing'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClusterController } from '../modules/core/cluster/cluster.controller'
import { ClusterService } from '../modules/core/cluster/cluster.service'
import { AuthService } from '../modules/infrastructure/auth/auth.service'
import { UserPermissionPolicy } from '../modules/infrastructure/permission/user/user-policy.service'
import { UserPermissionService } from '../modules/infrastructure/permission/user/user.service'
import { schemaComponents } from './schemas'
import { createSwaggerDocument } from './swagger-document'

describe('swaggerDocument', () => {
  let module: TestingModule
  let service: { listClustersForUser: ReturnType<typeof vi.fn> }

  beforeEach(async () => {
    service = { listClustersForUser: vi.fn().mockResolvedValue([]) }

    module = await Test.createTestingModule({
      controllers: [ClusterController],
      providers: [
        { provide: ClusterService, useValue: service },
        { provide: AuthService, useValue: { authenticate: vi.fn() } },
        UserPermissionService,
        UserPermissionPolicy,
      ],
    }).compile()
  })

  const buildDocument = () => {
    const app = module.createNestApplication(new FastifyAdapter())
    const document = createSwaggerDocument(app)
    void app.close()
    return document
  }

  it('should be generated from the controllers annotations', () => {
    const document = buildDocument()

    expect(document.info.title).toBe('Console Cloud π Native')
    expect(document.info.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(document.info.description).toContain('x-dso-token')
    expect(Object.keys(document.paths).every(path => path.startsWith('/api/v1/clusters'))).toBe(true)
  })

  it('should declare both security schemes and apply them globally', () => {
    const document = buildDocument()

    expect(document.components.securitySchemes.dsoToken).toMatchObject({ type: 'apiKey', in: 'header', name: 'x-dso-token' })
    expect(document.components.securitySchemes.keycloakJwt).toMatchObject({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    expect(document.security).toEqual([{ dsoToken: [] }, { keycloakJwt: [] }])
    for (const methods of Object.values(document.paths)) {
      for (const operation of Object.values(methods)) {
        expect(operation.tags).toEqual(['clusters'])
      }
    }
  })

  it('should expose the registered zod schemas as OpenAPI components', () => {
    const document = buildDocument()

    expect(Object.keys(document.components.schemas).sort()).toEqual(Object.keys(schemaComponents).sort())
    const cluster = document.components.schemas.CleanedClusterSchema
    expect(cluster.type).toBe('object')
    expect(cluster.properties).toHaveProperty('id')
  })
})
