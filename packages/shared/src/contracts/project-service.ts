import { apiPrefix, contractInstance } from '../api-client.js'
import { UpdatePluginsConfigBodySchema } from '../schemas/config.js'
import { GetServicesQuerySchema, ServiceSchema } from '../schemas/services.js'
import { baseHeaders, ErrorSchema } from './_utils.js'
import { ProjectParams } from './project.js'

export const projectServiceContract = contractInstance.router({
  getServices: {
    method: 'GET',
    path: '',
    query: GetServicesQuerySchema,
    pathParams: ProjectParams,
    responses: {
      200: ServiceSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updateProjectServices: {
    method: 'POST',
    path: '',
    pathParams: ProjectParams,
    body: UpdatePluginsConfigBodySchema,
    responses: {
      204: null,
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/projects/:projectId/services`,
})
