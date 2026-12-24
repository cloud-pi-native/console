import type { ServiceChain, ServiceChainDetails, ServiceChainFlows } from '@cpn-console/shared'
import type { TestingModule } from '@nestjs/testing'
import type { MockProxy } from 'vitest-mock-extended'
import { ServiceChainDetailsSchema, ServiceChainFlowsSchema, ServiceChainListSchema } from '@cpn-console/shared'
import { HttpStatus, NotFoundException } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { beforeEach, describe, expect, it } from 'vitest'
import { mock } from 'vitest-mock-extended'
import { OpenCdsClientService } from './open-cds-client.service'
import { ServiceChainService } from './service-chain.service'
import { OpenCdsClientError } from './service-chain.utils'

describe('serviceChainService', () => {
  let module: TestingModule
  let service: ServiceChainService
  let openCdsClient: MockProxy<OpenCdsClientService>

  beforeEach(async () => {
    openCdsClient = mock<OpenCdsClientService>()

    module = await Test.createTestingModule({
      providers: [
        ServiceChainService,
        { provide: OpenCdsClientService, useValue: openCdsClient },
      ],
    }).compile()

    service = module.get<ServiceChainService>(ServiceChainService)
  })

  const uuid = '550e8400-e29b-41d4-a716-446655440000'

  const mockServiceChain: ServiceChain = {
    id: uuid,
    state: 'opened',
    commonName: 'test.example.com',
    pai: 'test-pai',
    network: 'RIE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
  const mockServiceChainDetails: ServiceChainDetails = {
    ...mockServiceChain,
    validationId: uuid,
    validatedBy: null,
    ref: null,
    location: 'SIR',
    targetAddress: '10.0.0.1',
    projectId: uuid,
    env: 'INT',
    subjectAlternativeName: [],
    redirect: false,
    antivirus: null,
    websocket: false,
    ipWhiteList: [],
    sslOutgoing: false,
  }
  const flowDetails: NonNullable<ServiceChainFlows['reserve_ip']> = {
    state: 'success',
    input: {},
    output: {},
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
  const mockServiceChainFlows: ServiceChainFlows = {
    reserve_ip: flowDetails,
    create_cert: null,
    call_exec: flowDetails,
    activate_ip: flowDetails,
    dns_request: flowDetails,
  }

  describe('list', () => {
    it('should call GET /requests and parse response', async () => {
      openCdsClient.get.mockResolvedValue([mockServiceChain])

      const result = await service.list()

      expect(openCdsClient.get).toHaveBeenCalledWith('/requests', ServiceChainListSchema)
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe(uuid)
    })
  })

  describe('getDetails', () => {
    it('should call GET /requests/:id and parse response', async () => {
      openCdsClient.get.mockResolvedValue(mockServiceChainDetails)

      const result = await service.getDetails(uuid)

      expect(openCdsClient.get).toHaveBeenCalledWith(`/requests/${uuid}`, ServiceChainDetailsSchema)
      expect(result.id).toBe(uuid)
      expect(result.location).toBe('SIR')
    })
  })

  describe('retry', () => {
    it('should call POST /requests/:id/retry', async () => {
      openCdsClient.post.mockResolvedValue()

      await service.retry(uuid)

      expect(openCdsClient.post).toHaveBeenCalledWith(`/requests/${uuid}/retry`)
    })
  })

  describe('validate', () => {
    it('should call POST /validate/:validationId', async () => {
      openCdsClient.post.mockResolvedValue()

      await service.validate(uuid)

      expect(openCdsClient.post).toHaveBeenCalledWith(`/validate/${uuid}`)
    })
  })

  describe('getFlows', () => {
    it('should call GET /requests/:id/flows and parse response', async () => {
      openCdsClient.get.mockResolvedValue(mockServiceChainFlows)

      const result = await service.getFlows(uuid)

      expect(openCdsClient.get).toHaveBeenCalledWith(`/requests/${uuid}/flows`, ServiceChainFlowsSchema)
      expect(result.reserve_ip.state).toBe('success')
      expect(result.create_cert).toBeNull()
    })
  })

  it('passes on what OpenCDS says about the requested service chain', async () => {
    openCdsClient.get.mockRejectedValue(new OpenCdsClientError(HttpStatus.NOT_FOUND, 'Not Found'))
    openCdsClient.post.mockRejectedValue(new OpenCdsClientError(HttpStatus.TOO_MANY_REQUESTS, 'Too Many Requests'))

    await expect(service.getDetails(uuid)).rejects.toBeInstanceOf(NotFoundException)
    await expect(service.retry(uuid)).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS, message: 'Cette opération a déjà été effectuée' })
  })

  it('reports every other failure as the one of OpenCDS', async () => {
    const failure = new OpenCdsClientError(HttpStatus.NOT_FOUND, 'Not Found')
    openCdsClient.get.mockRejectedValue(failure)

    await expect(service.list()).rejects.toBe(failure)
  })
})
