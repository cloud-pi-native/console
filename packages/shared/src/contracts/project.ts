import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { BulkActionProjectBodySchema, CreateProjectBodySchema, ListProjectsQuerySchema, ProjectSchemaV2, ProjectSecretsSchema, UpdateProjectBodySchema } from '../schemas/project.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const ProjectParams = z.object({
  projectId: z.string().regex(/[a-z0-9-]*/), // uuid or slug like
})

export const projectContract = contractInstance.router({
  createProject: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: CreateProjectBodySchema,
    responses: {
      201: ProjectSchemaV2.omit({ name: true }).extend({ name: z.string().describe('Name of the project.') }),
      400: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  bulkActionProject: {
    method: 'POST',
    path: '-bulk',
    contentType: 'application/json',
    body: BulkActionProjectBodySchema,
    responses: {
      202: null,
      400: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },

  getProject: {
    method: 'GET',
    path: '/:projectId',
    pathParams: ProjectParams,
    responses: {
      200: ProjectSchemaV2.omit({ name: true }).extend({ name: z.string().describe('Name of the project.') }),
      401: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  listProjects: {
    method: 'GET',
    path: '',
    query: ListProjectsQuerySchema,
    responses: {
      200: ProjectSchemaV2.omit({
        name: true,
      }).extend({ name: z.string().describe('Name of the project.') }).array(),
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  getProjectSecrets: {
    method: 'GET',
    path: `/:projectId/secrets`,
    pathParams: ProjectParams,
    responses: {
      200: ProjectSecretsSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updateProject: {
    method: 'PUT',
    path: `/:projectId`,
    pathParams: ProjectParams,
    body: UpdateProjectBodySchema,
    responses: {
      200: ProjectSchemaV2.omit({ name: true }).extend({ name: z.string().describe('Name of the project.') }),
      500: ErrorSchema,
    },
  },

  replayHooksForProject: {
    method: 'PUT',
    path: `/:projectId/hooks`,
    body: ContractNoBody,
    pathParams: ProjectParams,
    responses: {
      204: null,
      500: ErrorSchema,
    },
  },

  archiveProject: {
    method: 'DELETE',
    path: `/:projectId`,
    pathParams: ProjectParams,
    body: ContractNoBody,
    responses: {
      204: null,
      500: ErrorSchema,
      502: ErrorSchema,
    },
  },

  getProjectsData: {
    method: 'GET',
    path: `/data`,
    responses: {
      200: z.string(),
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/projects`,
})
