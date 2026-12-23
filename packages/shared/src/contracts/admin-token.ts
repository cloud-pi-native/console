import type { ClientInferRequest } from '@ts-rest/core'
import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { CoerceBooleanSchema } from '../schemas/_utils.js'
import { AdminTokenSchema, ExposedAdminTokenSchema } from '../schemas/token.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const adminTokenContract = contractInstance.router({
  listAdminTokens: {
    method: 'GET',
    path: '',
    summary: 'Get admin tokens',
    description: 'Get all admin tokens. Revoked tokens are listed only with withRevoked=true.',
    query: z.object({
      withRevoked: CoerceBooleanSchema
        .optional(),
    }),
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
    summary: 'Create admin token',
    description: 'Create an admin token. Its secret value (password) is returned only in this response.',
    body: AdminTokenSchema.pick({ name: true, permissions: true, expirationDate: true }).required(),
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
    summary: 'Revoke admin token',
    description: 'Revoke an admin token by its ID.',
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

export type ListAdminTokensQuery = ClientInferRequest<typeof adminTokenContract.listAdminTokens>['query']
export type CreateAdminTokenBody = ClientInferRequest<typeof adminTokenContract.createAdminToken>['body']
