import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { AdminRoleSchema, CreateAdminRoleBodySchema, PatchAdminRolesBodySchema, RoleMemberCountsSchema } from '../schemas/role.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const adminRoleContract = contractInstance.router({
  listAdminRoles: {
    method: 'GET',
    path: '',
    responses: {
      200: AdminRoleSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  createAdminRole: {
    method: 'POST',
    path: '',
    body: CreateAdminRoleBodySchema,
    responses: {
      201: AdminRoleSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      422: ErrorSchema,
    },
  },

  patchAdminRoles: {
    method: 'PATCH',
    path: '',
    body: PatchAdminRolesBodySchema,
    responses: {
      200: AdminRoleSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      422: ErrorSchema,
    },
  },

  adminRoleMemberCounts: {
    method: 'GET',
    path: `/member-counts`,
    responses: {
      200: RoleMemberCountsSchema, // Record<role uuid, number of member>
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  deleteAdminRole: {
    method: 'DELETE',
    path: `/:roleId`,
    pathParams: z.object({
      roleId: z.string().uuid(),
    }),
    body: ContractNoBody,
    responses: {
      204: null,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      422: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/admin/roles`,
})
