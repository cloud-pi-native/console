import type { ClientInferRequest } from '@ts-rest/core'
import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { MemberSchema } from '../schemas/user.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const projectMemberContract = contractInstance.router({
  listMembers: {
    method: 'GET',
    path: '',
    summary: 'Get project members',
    description: 'Get the members of a project.',
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      200: MemberSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  addMember: {
    method: 'POST',
    path: '',
    summary: 'Add project member',
    description: 'Add a user to a project, by email or user ID, and return the updated list of members.',
    body: z.object({ email: z.string() }).or(z.object({ userId: z.string() })),
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      201: MemberSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  patchMembers: {
    method: 'PATCH',
    path: '',
    summary: 'Update project members',
    description: 'Set the roles of several project members at once and return the updated list of members.',
    body: z.object({
      userId: z.string().uuid(),
      roles: z.string().uuid().array(),
    }).array(),
    pathParams: z.object({ projectId: z.string().uuid() }),
    responses: {
      200: MemberSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
  removeMember: {
    method: 'DELETE',
    path: `/:userId`,
    summary: 'Remove project member',
    description: 'Remove a user from a project.',
    pathParams: z.object({
      projectId: z.string().uuid(),
      userId: z.string().uuid(),
    }),
    body: ContractNoBody,
    responses: {
      204: MemberSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/projects/:projectId/members`,
})

export type PatchMembersBody = ClientInferRequest<typeof projectMemberContract.patchMembers>['body']
