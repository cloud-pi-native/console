import type { ProjectV2 } from '@cpn-console/shared'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../api/xhr-client.js'
import { Project } from './project-utils.js'

const syncRepository = vi.spyOn(apiClient.RepositoriesV2, 'syncRepositoryV2')

const ownerId = 'cb8e5b4b-7b7b-40f5-935f-594f48ae6565'
const date = '2026-01-01T00:00:00.000Z'
const project: ProjectV2 = {
  id: '011e7860-04d7-461f-912d-334c622d38b3',
  clusterIds: [],
  name: 'candilib',
  slug: 'candilib',
  description: '',
  status: 'created',
  locked: false,
  limitless: false,
  hprodCpu: 0,
  hprodGpu: 0,
  hprodMemory: 0,
  prodCpu: 0,
  prodGpu: 0,
  prodMemory: 0,
  members: [],
  ownerId,
  owner: { id: ownerId, firstName: 'Jean', lastName: 'Dupond', email: 'jean.dupond@test.com', type: 'human', createdAt: date, updatedAt: date, lastLogin: null },
  roles: [],
  everyonePerms: '0',
  lastSuccessProvisionningVersion: null,
  createdAt: date,
  updatedAt: date,
}

describe('project', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    setActivePinia(createPinia())
  })

  it('should keep the repository operation in progress until the synchronization ends', async () => {
    const response = Promise.withResolvers<Awaited<ReturnType<typeof apiClient.RepositoriesV2.syncRepositoryV2>>>()
    syncRepository.mockReturnValueOnce(response.promise)
    const { Repositories, operationsInProgress } = new Project(project)

    const sync = Repositories.sync('repositoryId', { syncAllBranches: true })
    await Promise.resolve()
    expect(operationsInProgress.value).toEqual(['repoManagement'])

    response.resolve({ status: 204, body: undefined, headers: new Headers() })
    await sync
    expect(operationsInProgress.value).toEqual([])
  })
})
