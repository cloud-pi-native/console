import type { ConfigType } from '@nestjs/config'
import type { Mock } from 'vitest'
import { faker } from '@faker-js/faker'
import { HttpStatus } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDeep } from 'vitest-mock-extended'
import { vaultConfigFactory } from '../../../config/vault.config'
import { VaultHttpClientService } from './vault-http-client.service'

function makeJsonResponse(payload: unknown, status: HttpStatus): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } })
}

describe('vaultHttpClientService', () => {
  let service: VaultHttpClientService
  let fetchMock: Mock<typeof fetch>

  beforeEach(async () => {
    const url = faker.internet.url()
    fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)

    const config = mockDeep<ConfigType<typeof vaultConfigFactory>>({
      token: faker.string.alphanumeric(24),
      url,
      internalUrl: url,
    })

    const module = await Test.createTestingModule({
      providers: [
        VaultHttpClientService,
        { provide: vaultConfigFactory.KEY, useValue: config },
      ],
    }).compile()

    service = module.get(VaultHttpClientService)
  })

  afterEach(() => vi.unstubAllGlobals())

  describe('send', () => {
    it('consumes a non-empty success body', async () => {
      const response = makeJsonResponse({ data: { id: faker.string.uuid() } }, HttpStatus.OK)
      fetchMock.mockResolvedValueOnce(response)

      await expect(service.send('identity/group-alias', { body: { name: faker.lorem.word() } })).resolves.toBeUndefined()

      expect(response.bodyUsed).toBe(true)
    })

    it('resolves on a bodyless 204', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: HttpStatus.NO_CONTENT }))

      await expect(service.send('kv/metadata/path')).resolves.toBeUndefined()
    })

    it('consumes the error body before rejecting', async () => {
      const reason = faker.lorem.sentence()
      const response = makeJsonResponse({ errors: [reason] }, HttpStatus.BAD_REQUEST)
      fetchMock.mockResolvedValueOnce(response)

      await expect(service.send('kv/data/path')).rejects.toMatchObject({
        name: 'VaultError',
        kind: 'HttpError',
        status: HttpStatus.BAD_REQUEST,
        reasons: [reason],
      })

      expect(response.bodyUsed).toBe(true)
    })
  })
})
