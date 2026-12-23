import { apiPrefix, contractInstance } from '../api-client.js'
import { GetAllUsersQuerySchema, GetMatchingUsersQuerySchema, PatchUsersBodySchema, UserSchema } from '../schemas/index.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const userContract = contractInstance.router({
  getMatchingUsers: {
    method: 'GET',
    path: `${apiPrefix}/users/matching`,
    query: GetMatchingUsersQuerySchema,
    responses: {
      200: UserSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  auth: {
    method: 'GET',
    path: `${apiPrefix}/auth`,
    responses: {
      200: UserSchema,
      307: null,
      500: ErrorSchema,
    },
  },

  getAllUsers: {
    method: 'GET',
    path: `${apiPrefix}/users`,
    query: GetAllUsersQuerySchema,
    responses: {
      200: UserSchema.array(),
      400: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  patchUsers: {
    method: 'PATCH',
    path: `${apiPrefix}/users`,
    body: PatchUsersBodySchema,
    responses: {
      200: UserSchema.array(),
      400: ErrorSchema,
      403: ErrorSchema,
      422: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
})
