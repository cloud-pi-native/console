import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { CleanedClusterSchema, ClusterAssociatedEnvironmentsSchema, ClusterDetailsSchema, ClusterUsageSchema, CreateClusterBodySchema, DeleteClusterQuerySchema, UpdateClusterBodySchema } from '../schemas/cluster.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const ClusterParams = z.object({
  clusterId: CleanedClusterSchema.shape.id,
})

export const clusterContract = contractInstance.router({
  listClusters: {
    method: 'GET',
    path: '',
    responses: {
      200: z.array(CleanedClusterSchema),
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  createCluster: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: CreateClusterBodySchema,
    responses: {
      201: ClusterDetailsSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  getClusterDetails: {
    method: 'GET',
    path: `/:clusterId`,
    pathParams: ClusterParams,
    responses: {
      200: ClusterDetailsSchema,
      401: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  getClusterUsage: {
    method: 'GET',
    path: `/usage/:clusterId`,
    pathParams: ClusterParams,
    responses: {
      200: ClusterUsageSchema,
      401: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  getClusterEnvironments: {
    method: 'GET',
    path: `/:clusterId/environments`,
    pathParams: ClusterParams,
    responses: {
      200: ClusterAssociatedEnvironmentsSchema,
      401: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updateCluster: {
    method: 'PUT',
    path: `/:clusterId`,
    pathParams: ClusterParams,
    body: UpdateClusterBodySchema,
    responses: {
      200: ClusterDetailsSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  deleteCluster: {
    method: 'DELETE',
    path: `/:clusterId`,
    query: DeleteClusterQuerySchema,
    pathParams: ClusterParams,
    body: ContractNoBody,
    responses: {
      204: z.string()
        .nullable(),
      400: ErrorSchema,
      401: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/clusters`,
})
