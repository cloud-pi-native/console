import { apiPrefix, contractInstance } from '../api-client.js'
import { ServiceHealthDetailsSchema, ServiceHealthSchema } from '../schemas/services.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const serviceContract = contractInstance.router({
  getServiceHealth: {
    method: 'GET',
    path: '/health-services',
    responses: {
      200: ServiceHealthSchema.array(),
      500: ErrorSchema,
    },
  },

  getCompleteServiceHealth: {
    method: 'GET',
    path: '/complete-services',
    responses: {
      200: ServiceHealthDetailsSchema.array(),
      401: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  refreshServiceHealth: {
    method: 'GET',
    path: '/refresh-services',
    responses: {
      200: ServiceHealthSchema.array(),
      401: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}`,
})
