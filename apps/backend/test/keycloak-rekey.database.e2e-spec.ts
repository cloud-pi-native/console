import type { TestingModule } from '@nestjs/testing'
import { createHash } from 'node:crypto'
import { faker } from '@faker-js/faker'
import { Test } from '@nestjs/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaService } from '../src/modules/infrastructure/database/prisma.service'
import { KeycloakDatastoreService } from '../src/modules/integrations/keycloak/keycloak-datastore.service'

const canRunRekeyE2E = Boolean(process.env.E2E)

const describeWithRekeyE2E = describe.runIf(canRunRekeyE2E)

describeWithRekeyE2E('KeycloakDatastoreService.rekeyUser (e2e)', () => {
  let moduleRef: TestingModule
  let service: KeycloakDatastoreService
  let prisma: PrismaService
  let oldId: string
  let newId: string

  const seedUser = (id: string) => ({
    id,
    email: `${id}@e2e.example.fr`,
    firstName: 'E2E',
    lastName: 'RekeySpec',
    type: 'human',
    adminRoleIds: ['00000000-0000-4000-8000-000000000001'],
  })

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      providers: [KeycloakDatastoreService, PrismaService],
    }).compile()
    await moduleRef.init()
    service = moduleRef.get(KeycloakDatastoreService)
    prisma = moduleRef.get(PrismaService)

    oldId = faker.string.uuid()
    newId = faker.string.uuid()
    const projectId = faker.string.uuid()

    await prisma.user.create({
      data: {
        id: oldId,
        email: `${oldId}@e2e.example.fr`,
        firstName: 'E2E',
        lastName: 'RekeySpec',
        type: 'human',
        adminRoleIds: ['00000000-0000-4000-8000-000000000001'],
        logs: { create: { data: {}, action: 'e2e-rekey' } },
        adminTokens: {
          create: {
            name: 'e2e-rekey-admin-token',
            permissions: BigInt('0b110000000000000000'),
            hash: createHash('sha256').update(faker.string.alphanumeric(48)).digest('hex'),
          },
        },
      },
    })
    await prisma.project.create({
      data: {
        id: projectId,
        name: 'e2e-rekey-project',
        slug: `e2e-rekey-${oldId.slice(0, 8)}`,
        ownerId: oldId,
        hprodCpu: 1,
        hprodGpu: 0,
        hprodMemory: 1,
        prodCpu: 1,
        prodGpu: 0,
        prodMemory: 1,
      },
    })
    await prisma.projectMembers.create({
      data: {
        projectId,
        userId: oldId,
        roleIds: ['00000000-0000-4000-8000-000000000002'],
      },
    })
  })

  afterAll(async () => {
    await prisma.projectMembers.deleteMany({ where: { user: { lastName: 'RekeySpec' } } })
    await prisma.project.deleteMany({ where: { slug: { startsWith: 'e2e-rekey-' } } })
    await prisma.user.deleteMany({ where: { lastName: 'RekeySpec' } })
    await moduleRef.close()
  })

  it('swaps the id and cascades children in one transaction', async () => {
    const result = await service.rekeyUser({
      oldId,
      newId,
      email: seedUser(oldId).email,
      firstName: 'Marie',
      lastName: 'RekeySpec',
      adminRoleIds: ['00000000-0000-4000-8000-000000000001'],
    })

    expect(result.id).toBe(newId)
    expect(result.projectMemberships).toEqual([{ projectId: expect.any(String) }])

    const parent = await prisma.user.findUnique({ where: { id: newId }, include: { logs: true, adminTokens: true, projectMembers: true } })
    expect(parent?.logs).toHaveLength(1)
    expect(parent?.adminTokens).toHaveLength(1)
    expect(parent?.projectMembers).toHaveLength(1)

    expect(await prisma.user.findUnique({ where: { id: oldId } })).toBeNull()
    const project = await prisma.project.findUnique({ where: { slug: `e2e-rekey-${oldId.slice(0, 8)}` } })
    expect(project?.ownerId).toBe(newId)
  })
})
