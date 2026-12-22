import type { ClientInferRequest } from '@ts-rest/core'
import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { permissionLevelSchema } from '../schemas/_utils.js'
import { ProjectRoleSchema } from '../schemas/role.js'
import { isSystemRoleType } from '../utils/roles.js'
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
    body: ProjectRoleSchema.omit({ position: true, id: true, projectId: true }).extend({ permissions: permissionLevelSchema.default('0') })
      .refine(({ type }) => !isSystemRoleType(type), { message: 'Impossible de créer un rôle système' })
      .refine(({ oidcGroup }) => oidcGroup === undefined || oidcGroup.startsWith('/'), { message: 'oidcGroup doit commencer par /' }),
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
