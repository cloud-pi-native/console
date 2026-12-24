import type { ServiceChain, ServiceChainDetails, ServiceChainFlows } from '@cpn-console/shared'
import {
  ServiceChainDetailsSchema,
  ServiceChainFlowsSchema,
  ServiceChainListSchema,
} from '@cpn-console/shared'
import { Inject, Injectable } from '@nestjs/common'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'
import { OpenCdsClientService } from './open-cds-client.service'
import { throwServiceChainError } from './service-chain.utils'

@Injectable()
export class ServiceChainService {
  constructor(@Inject(OpenCdsClientService) private readonly openCdsClient: OpenCdsClientService) {}

  @StartActiveSpan()
  async list(): Promise<ServiceChain[]> {
    return this.openCdsClient.get('/requests', ServiceChainListSchema)
  }

  @StartActiveSpan()
  async getDetails(id: string): Promise<ServiceChainDetails> {
    return this.openCdsClient.get(`/requests/${id}`, ServiceChainDetailsSchema).catch(throwServiceChainError)
  }

  @StartActiveSpan()
  async retry(id: string): Promise<void> {
    await this.openCdsClient.post(`/requests/${id}/retry`).catch(throwServiceChainError)
  }

  @StartActiveSpan()
  async validate(validationId: string): Promise<void> {
    await this.openCdsClient.post(`/validate/${validationId}`).catch(throwServiceChainError)
  }

  @StartActiveSpan()
  async getFlows(id: string): Promise<ServiceChainFlows> {
    return this.openCdsClient.get(`/requests/${id}/flows`, ServiceChainFlowsSchema).catch(throwServiceChainError)
  }
}
