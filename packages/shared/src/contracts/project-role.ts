import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { CreateProjectRoleBodySchema, PatchProjectRolesBodySchema, ProjectRoleSchema, RoleMemberCountsSchema } from '../schemas/role.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const projectRoleContract = contractInstance.router({
  listProjectRoles: {
    method: 'GET',
    path: '',
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      200: ProjectRoleSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  createProjectRole: {
    method: 'POST',
    path: '',
    body: CreateProjectRoleBodySchema,
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      // 200: z.any(),
      201: ProjectRoleSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  patchProjectRoles: {
    method: 'PATCH',
    path: '',
    pathParams: z.object({ projectId: z.string().uuid() }),
    // body: z.any(),
    body: PatchProjectRolesBodySchema,
    responses: {
      // 200: z.any(),
      200: ProjectRoleSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  projectRoleMemberCounts: {
    method: 'GET',
    path: `/member-counts`,
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      200: RoleMemberCountsSchema, // Record<role uuid, number of member>
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  deleteProjectRole: {
    method: 'DELETE',
    path: `/:roleId`,
    pathParams: z.object({
      projectId: z.string().uuid(),
      roleId: z.string().uuid(),
    }),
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
  pathPrefix: `${apiPrefix}/projects/:projectId/roles`,
})
