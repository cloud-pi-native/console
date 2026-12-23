import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import {
  CreateDeploymentBodySchema,
  DeploymentSchema,
  UpdateDeploymentBodySchema,
} from '../schemas/index.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const deploymentContract = contractInstance.router({
  createDeployment: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: CreateDeploymentBodySchema,
    responses: {
      201: DeploymentSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  listDeployments: {
    method: 'GET',
    path: '',
    responses: {
      200: DeploymentSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updateDeployment: {
    method: 'PUT',
    path: `/:deploymentId`,
    pathParams: z.object({
      deploymentId: z.string()
        .uuid(),
    }),
    body: UpdateDeploymentBodySchema,
    responses: {
      200: DeploymentSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  deleteDeployment: {
    method: 'DELETE',
    path: `/:deploymentId`,
    body: ContractNoBody,
    pathParams: z.object({
      deploymentId: z.string()
        .uuid(),
    }),
    responses: {
      204: null,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/projects/:projectId/deployments`,
  pathParams: z.object({
    projectId: z.string().uuid(),
  }),
})
