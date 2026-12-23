import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { CreateStageBodySchema, StageAssociatedEnvironmentsSchema, StageSchema, UpdateStageBodySchema } from '../schemas/index.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const stageContract = contractInstance.router({
  listStages: {
    method: 'GET',
    path: '',
    responses: {
      200: StageSchema.array(),
      500: ErrorSchema,
    },
  },

  createStage: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: CreateStageBodySchema,
    responses: {
      201: StageSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  getStageEnvironments: {
    method: 'GET',
    path: `/:stageId/environments`,
    pathParams: z.object({
      stageId: z.string()
        .uuid(),
    }),
    responses: {
      200: StageAssociatedEnvironmentsSchema,
      500: ErrorSchema,
    },
  },

  updateStage: {
    method: 'PUT',
    path: `/:stageId`,
    pathParams: z.object({
      stageId: z.string()
        .uuid(),
    }),
    body: UpdateStageBodySchema,
    responses: {
      200: StageSchema,
      500: ErrorSchema,
    },
  },

  deleteStage: {
    method: 'DELETE',
    path: `/:stageId`,
    body: ContractNoBody,
    pathParams: z.object({
      stageId: z.string()
        .uuid(),
    }),
    responses: {
      204: null,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/stages`,
})
