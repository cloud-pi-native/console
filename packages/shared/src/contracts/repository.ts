import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { RepoSchema } from '../schemas/repository.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const repositoryContract = contractInstance.router({
  createRepository: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: RepoSchema.omit({ id: true, createdAt: true, updatedAt: true, branchName: true }),
    responses: {
      201: RepoSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  listRepositories: {
    method: 'GET',
    path: '',
    query: z.object({
      projectId: z.string()
        .uuid(),
    }),
    responses: {
      200: z.array(RepoSchema
        .omit({ internalRepoName: true })
        .extend({ internalRepoName: z.string() }),
      ),
      500: ErrorSchema,
    },
  },

  syncRepository: {
    method: 'POST',
    path: `/:repositoryId/sync`,
    pathParams: z.object({
      repositoryId: z.string()
        .uuid(),
    }),
    body: z.object({
      syncAllBranches: z.boolean(),
      branchName: z.string().optional(),
    }),
    responses: {
      204: null,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updateRepository: {
    method: 'PUT',
    path: `/:repositoryId`,
    pathParams: z.object({
      repositoryId: z.string()
        .uuid(),
    }),
    body: RepoSchema.omit({ createdAt: true, updatedAt: true, branchName: true }).partial(),
    responses: {
      200: RepoSchema,
      500: ErrorSchema,
    },
  },

  deleteRepository: {
    method: 'DELETE',
    path: `/:repositoryId`,
    body: ContractNoBody,
    pathParams: z.object({
      repositoryId: z.string()
        .uuid(),
    }),
    responses: {
      204: null,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/repositories`,
})
