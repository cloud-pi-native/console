import type { ClientInferRequest } from '@ts-rest/core'
import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { AdminRoleSchema } from '../schemas/role.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const adminRoleContract = contractInstance.router({
  listAdminRoles: {
    method: 'GET',
    path: '',
    summary: 'Get admin roles',
    description: 'Get all admin roles.',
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
    summary: 'Create admin role',
    description: 'Create a new admin role and return the updated list of admin roles.',
    body: AdminRoleSchema.pick({ name: true }),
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
    summary: 'Update admin roles',
    description: 'Update several admin roles at once and return the updated list of admin roles.',
    body: AdminRoleSchema.partial({ name: true, permissions: true, position: true, oidcGroup: true, type: true }).array(),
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
    summary: 'Count admin role members',
    description: 'Get the number of members of each admin role, keyed by role ID.',
    responses: {
      200: z.record(z.number().min(0)), // Record<role uuid, number of member>
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },

  deleteAdminRole: {
    method: 'DELETE',
    path: `/:roleId`,
    summary: 'Delete admin role',
    description: 'Delete an admin role by its ID.',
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

export type PatchAdminRolesBody = ClientInferRequest<typeof adminRoleContract.patchAdminRoles>['body']
