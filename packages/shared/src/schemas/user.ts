import { z } from 'zod'
import { AtDatesToStringExtend, dateToString, UuidOrCsvUuidSchema } from './_utils.js'
import { RoleNameCsvSchema } from './role.js'

export const UserSchema = z.object({
  id: z.string()
    .uuid(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  adminRoleIds: z.string().uuid().array(),
  type: z.enum(['human', 'ghost', 'bot']),
  lastLogin: dateToString.optional().nullable(),
})
  .extend(AtDatesToStringExtend)

export const MemberSchema = z.object({
  userId: z.string()
    .uuid(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string()
    .email(),
  roleIds: z.string().uuid().array(),
})

export const ProjectMemberSchema = MemberSchema.and(z.object({
  projectId: z.string().uuid(),
}))

export const AddMemberBodySchema = z.object({ email: z.string() }).or(z.object({ userId: z.string() }))

export const PatchMembersBodySchema = z.object({
  userId: z.uuid(),
  roles: z.uuid().array(),
}).array()

export const GetMatchingUsersQuerySchema = z.object({
  letters: z.string(),
  notInProjectId: z.uuid().optional(),
})

export const GetAllUsersQuerySchema = z.object({
  adminRoles: RoleNameCsvSchema
    .optional(),
  adminRoleIds: UuidOrCsvUuidSchema
    .optional(),
  memberOfIds: UuidOrCsvUuidSchema
    .optional(),
  relationType: z.enum(['OR', 'AND'])
    .optional(),
})

export const PatchUsersBodySchema = UserSchema.pick({ adminRoleIds: true, id: true }).array()

export type User = z.infer<typeof UserSchema>
export type Member = z.infer<typeof MemberSchema>
export type ProjectMember = z.infer<typeof ProjectMemberSchema>
export type AddMemberBody = z.infer<typeof AddMemberBodySchema>
export type PatchMembersBody = z.infer<typeof PatchMembersBodySchema>
export type GetMatchingUsersQuery = z.infer<typeof GetMatchingUsersQuerySchema>
export type GetAllUsersQuery = z.infer<typeof GetAllUsersQuerySchema>
export type PatchUsersBody = z.infer<typeof PatchUsersBodySchema>
