import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { AdminTokenSchema, CreateAdminTokenBodySchema, ExposedAdminTokenSchema, ListAdminTokensQuerySchema } from '../schemas/token.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const adminTokenContract = contractInstance.router({
  listAdminTokens: {
    method: 'GET',
    path: '',
    query: ListAdminTokensQuerySchema,
    responses: {
      200: AdminTokenSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  createAdminToken: {
    method: 'POST',
    path: '',
    body: CreateAdminTokenBodySchema,
    responses: {
      201: ExposedAdminTokenSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  deleteAdminToken: {
    method: 'DELETE',
    path: `/:tokenId`,
    pathParams: z.object({ tokenId: z.string().uuid() }),
    body: ContractNoBody,
    responses: {
      204: null,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/admin/tokens`,
})
