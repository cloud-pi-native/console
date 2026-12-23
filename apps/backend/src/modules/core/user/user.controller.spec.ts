import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import type { TestingModule } from '@nestjs/testing'
import type { FastifyRequest } from 'fastify'
import type { MockProxy } from 'vitest-mock-extended'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { GetAllUsersQuerySchema } from '@cpn-console/shared'
import { faker } from '@faker-js/faker'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mock } from 'vitest-mock-extended'
import { AuthService } from '../../infrastructure/auth/auth.service'
import { DsoTokenService } from '../../infrastructure/auth/dso-token/dso-token.service'
import { KeycloakJwtService } from '../../infrastructure/auth/keycloak-jwt/keycloak-jwt.service'
import { UserPermissionPolicy } from '../../infrastructure/permission/user/user-policy.service'
import { makeUserContext } from '../../infrastructure/permission/user/user-testing.utils'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { UserPermissionService } from '../../infrastructure/permission/user/user.service'
import { makeUser } from './user-testing.utils'
import { UserController } from './user.controller'
import { UserService } from './user.service'
import { toContractUser } from './user.utils'

describe('userController', () => {
  let module: TestingModule
  let controller: UserController
  let service: MockProxy<UserService>

  beforeEach(async () => {
    service = mock<UserService>()

    module = await Test.createTestingModule({
      controllers: [UserController],
      providers: [
        { provide: UserService, useValue: service },
      ],
    })
      .overrideGuard(UserGuard)
      .useValue({ canActivate: () => true })
      .compile()

    controller = module.get<UserController>(UserController)
  })

  it('should be defined', () => {
    expect(controller).toBeDefined()
  })

  it('delegates list with relationType defaulted to AND and stripped from the query', async () => {
    const users = [makeUser()]
    service.getAllUsers.mockResolvedValue(users)

    const result = await controller.getAllUsers(GetAllUsersQuerySchema.parse({ adminRoleIds: 'd33a4d4a-3543-4bba-b880-d2d4efb9607c', relationType: 'OR' }))

    expect(result).toEqual(users.map(toContractUser))
    expect(service.getAllUsers).toHaveBeenCalledWith(GetAllUsersQuerySchema.parse({ adminRoleIds: 'd33a4d4a-3543-4bba-b880-d2d4efb9607c', relationType: 'OR' }))
  })

  it('delegates matching query to the service', async () => {
    const users = [makeUser()]
    service.getMatchingUsers.mockResolvedValue(users)
    const query = { letters: 'ab' }

    expect(await controller.getMatchingUsers(query)).toEqual(users.map(toContractUser))
    expect(service.getMatchingUsers).toHaveBeenCalledWith(query)
  })

  it('delegates patch body to the service with the request context', async () => {
    const users = [makeUser()]
    service.patchUsers.mockResolvedValue(users)
    const body = [{ id: users[0].id, adminRoleIds: ['r1'] }]
    const user = { userId: faker.string.uuid() } as UserContext
    const request = { id: faker.string.uuid() } as FastifyRequest

    expect(await controller.patchUsers(body, user, request)).toEqual(users.map(toContractUser))
    expect(service.patchUsers).toHaveBeenCalledWith(body, user.userId, request.id)
  })
})

describe('userController authentication', () => {
  let app: NestFastifyApplication
  let service: MockProxy<UserService>
  let keycloakJwtService: MockProxy<KeycloakJwtService>

  beforeEach(async () => {
    service = mock<UserService>()
    keycloakJwtService = mock<KeycloakJwtService>()

    const module = await Test.createTestingModule({
      controllers: [UserController],
      providers: [
        AuthService,
        UserPermissionPolicy,
        UserPermissionService,
        { provide: UserService, useValue: service },
        { provide: DsoTokenService, useValue: mock<DsoTokenService>() },
        { provide: KeycloakJwtService, useValue: keycloakJwtService },
      ],
    }).compile()

    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await app.init()
  })

  afterEach(async () => {
    await app.close()
  })

  it('rejects an unauthenticated matching search with 401 before reaching the service', async () => {
    service.getMatchingUsers.mockResolvedValue([makeUser()])

    const response = await app.inject({ method: 'GET', url: '/api/v1/users/matching?letters=ab' })

    expect(response.statusCode).toEqual(401)
    expect(service.getMatchingUsers).not.toHaveBeenCalled()
  })

  it('serves the matching search to an authenticated user without admin permissions', async () => {
    const user = makeUser()
    service.getMatchingUsers.mockResolvedValue([user])
    keycloakJwtService.authenticate.mockResolvedValue(makeUserContext({ adminPermissions: 0n }))

    const response = await app.inject({ method: 'GET', url: '/api/v1/users/matching?letters=ab' })

    expect(response.statusCode).toEqual(200)
    expect(response.json()).toEqual([expect.objectContaining({ id: user.id })])
    expect(service.getMatchingUsers).toHaveBeenCalledWith({ letters: 'ab' })
  })
})
