import type { ClientInferRequest } from '@ts-rest/core'
import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { permissionLevelSchema } from '../schemas/_utils.js'
import { ProjectRoleSchema } from '../schemas/role.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const projectRoleContract = contractInstance.router({
  listProjectRoles: {
    method: 'GET',
    path: '',
    summary: 'Get project roles',
    description: 'Get the roles of a project.',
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
    summary: 'Create project role',
    description: 'Create a role in a project and return the updated list of roles.',
    body: ProjectRoleSchema.omit({ position: true, id: true, projectId: true }).extend({ permissions: permissionLevelSchema.default('0') }),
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
    summary: 'Update project roles',
    description: 'Update several roles of a project at once and return the updated list of roles.',
    pathParams: z.object({ projectId: z.string().uuid() }),
    // body: z.any(),
    body: ProjectRoleSchema.pick({ id: true }).merge(ProjectRoleSchema.omit({ id: true, projectId: true }).partial()).array(),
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
    summary: 'Count project role members',
    description: 'Get the number of members of each project role, keyed by role ID.',
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      200: z.record(z.number().min(0)), // Record<role uuid, number of member>
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  deleteProjectRole: {
    method: 'DELETE',
    path: `/:roleId`,
    summary: 'Delete project role',
    description: 'Delete a project role by its ID.',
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

export type PatchProjectRolesBody = ClientInferRequest<typeof projectRoleContract.patchProjectRoles>['body']
export type CreateProjectRoleBody = ClientInferRequest<typeof projectRoleContract.createProjectRole>['body']
