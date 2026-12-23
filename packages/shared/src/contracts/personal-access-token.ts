import type { ClientInferRequest } from '@ts-rest/core'
import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { CreatePersonalAccessTokenBodySchema, ExposedPersonalAccessTokenSchema, PersonalAccessTokenSchema } from '../schemas/token.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const personalAccessTokenContract = contractInstance.router({
  listPersonalAccessTokens: {
    method: 'GET',
    path: '',
    summary: 'Get personal access tokens',
    description: 'Get the personal access tokens of the authenticated user.',
    responses: {
      200: PersonalAccessTokenSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  createPersonalAccessToken: {
    method: 'POST',
    path: '',
    summary: 'Create personal access token',
    description: 'Create a personal access token for the authenticated user. Its secret value (password) is returned only in this response.',
    body: CreatePersonalAccessTokenBodySchema,
    responses: {
      201: ExposedPersonalAccessTokenSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  deletePersonalAccessToken: {
    method: 'DELETE',
    path: `/:tokenId`,
    summary: 'Delete personal access token',
    description: 'Delete a personal access token of the authenticated user by its ID.',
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
  pathPrefix: `${apiPrefix}/user/tokens`,
})

export type CreatePersonalAccessTokenRequest = ClientInferRequest<typeof personalAccessTokenContract.createPersonalAccessToken>['body']
