import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { AddMemberBodySchema, MemberSchema, PatchMembersBodySchema } from '../schemas/user.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const projectMemberContract = contractInstance.router({
  listMembers: {
    method: 'GET',
    path: '',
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
    body: AddMemberBodySchema,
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
    body: PatchMembersBodySchema,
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
    pathParams: z.object({
      projectId: z.string().uuid(),
      userId: z.string().uuid(),
    }),
    body: ContractNoBody,
    responses: {
      200: MemberSchema.array(),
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
