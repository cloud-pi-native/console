import { apiPrefix, contractInstance } from '../api-client.js'
import { GetLogsQuerySchema, PaginatedLogsSchema } from '../schemas/log.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const logContract = contractInstance.router({
  getLogs: {
    method: 'GET',
    path: '',
    query: GetLogsQuerySchema,
    responses: {
      200: PaginatedLogsSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/logs`,
})
