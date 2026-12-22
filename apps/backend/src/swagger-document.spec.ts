import type { TestingModule } from '@nestjs/testing'
import { createRequire } from 'node:module'
import { tokenHeaderName } from '@cpn-console/shared'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClusterController } from './modules/core/cluster/cluster.controller'
import { ClusterService } from './modules/core/cluster/cluster.service'
import { AuthService } from './modules/infrastructure/auth/auth.service'
import { UserPermissionPolicy } from './modules/infrastructure/permission/user/user-policy.service'
import { UserPermissionService } from './modules/infrastructure/permission/user/user.service'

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
    const { version } = createRequire(import.meta.url)('../../../package.json') as { version: string }
    const config = new DocumentBuilder()
      .setTitle('Console Cloud π Native')
      .setDescription('API de la Console Cloud π Native')
      .setVersion(version)
      .addApiKey({ type: 'apiKey', in: 'header', name: tokenHeaderName, description: 'Jeton d\'API console' }, 'dsoToken')
      .addSecurityRequirements('dsoToken')
      .build()
    const document = SwaggerModule.createDocument(app, config)
    void app.close()
    return document
  }

  it('should be generated from the controllers annotations', () => {
    const document = buildDocument()

    expect(document.info.title).toBe('Console Cloud π Native')
    expect(document.info.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(Object.keys(document.paths).every(path => path.startsWith('/api/v1/clusters'))).toBe(true)
  })

  it('should declare the console token security scheme and apply it globally', () => {
    const document = buildDocument()

    expect(document.components.securitySchemes.dsoToken).toMatchObject({ type: 'apiKey', in: 'header', name: 'x-dso-token' })
    expect(document.security).toEqual([{ dsoToken: [] }])
    for (const methods of Object.values(document.paths)) {
      for (const operation of Object.values(methods)) {
        expect(operation.tags).toEqual(['clusters'])
      }
    }
  })
})
