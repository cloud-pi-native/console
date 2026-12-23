import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import {
  ServiceChainDetailsSchema,
  ServiceChainFlowsSchema,
  ServiceChainSchema,
} from '../schemas/index.js'
import { baseHeaders, EmptySchema, ErrorSchema } from './_utils.js'

export const ServiceChainParams = z.object({
  serviceChainId: ServiceChainSchema.shape.id,
})

export const ServiceChainValidationParams = z.object({
  validationId: ServiceChainDetailsSchema.shape.validationId,
})

export const serviceChainContract = contractInstance.router(
  {
    listServiceChains: {
      method: 'GET',
      path: '',
      responses: {
        200: z.array(ServiceChainSchema),
        401: ErrorSchema,
        500: ErrorSchema,
      },
    },

    getServiceChainDetails: {
      method: 'GET',
      path: `/:serviceChainId`,
      pathParams: ServiceChainParams,
      responses: {
        200: ServiceChainDetailsSchema,
        401: ErrorSchema,
        404: ErrorSchema,
        500: ErrorSchema,
      },
    },

    retryServiceChain: {
      method: 'POST',
      path: `/:serviceChainId/retry`,
      pathParams: ServiceChainParams,
      body: ContractNoBody,
      responses: {
        204: null,
        401: ErrorSchema,
        404: ErrorSchema,
        429: EmptySchema, // Already successful, no retry needed
        500: ErrorSchema,
      },
    },

    validateServiceChain: {
      method: 'POST',
      path: `/validate/:validationId`,
      pathParams: ServiceChainValidationParams,
      body: ContractNoBody,
      responses: {
        204: null,
        401: ErrorSchema,
        404: ErrorSchema,
        429: EmptySchema, // Validation already done
        500: ErrorSchema,
      },
    },

    getServiceChainFlows: {
      method: 'GET',
      path: `/:serviceChainId/flows`,
      pathParams: ServiceChainParams,
      responses: {
        200: ServiceChainFlowsSchema,
        401: ErrorSchema,
        404: ErrorSchema,
        500: ErrorSchema,
      },
    },

  },
  {
    baseHeaders,
    pathPrefix: `${apiPrefix}/service-chains`,
  },
)
