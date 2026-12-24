import { z } from 'zod'
import { AtDatesToStringExtend, dateToString, UuidOrCsvUuidSchema } from './_utils.js'
import { RoleNameCsvSchema } from './role.js'

export const UserSchema = z.object({
  id: z.string()
    .uuid()
    .describe('ID of the user.'),
  firstName: z.string()
    .describe('First name of the user.'),
  lastName: z.string()
    .describe('Last name of the user.'),
  email: z.string()
    .describe('Email address of the user.'),
  adminRoleIds: z.string().uuid().array()
    .describe('IDs of the administration roles of the user.'),
  type: z.enum(['human', 'ghost', 'bot'])
    .describe('"human" for a person, "bot" for the account of a service token, "ghost" for a technical account.'),
  lastLogin: dateToString.optional().nullable()
    .describe('Date of the last access to the console.'),
})
  .extend(AtDatesToStringExtend)

export const MemberSchema = z.object({
  userId: z.string()
    .uuid()
    .describe('ID of the user.'),
  firstName: z.string()
    .describe('First name of the user.'),
  lastName: z.string()
    .describe('Last name of the user.'),
  email: z.string()
    .email()
    .describe('Email address of the user.'),
  roleIds: z.string().uuid().array()
    .describe('IDs of the project roles of the member.'),
})

export const ProjectMemberSchema = MemberSchema.and(z.object({
  projectId: z.string().uuid()
    .describe('ID of the project.'),
}))

export const AddMemberBodySchema = z.object({ email: z.string().describe('Email address of the user to add.') }).or(z.object({ userId: z.string().describe('ID of the user to add.') }))

export const PatchMembersBodySchema = z.object({
  userId: z.uuid()
    .describe('ID of the member to update.'),
  roles: z.uuid().array()
    .describe('IDs of the roles that replace the current ones.'),
}).array()

export const GetMatchingUsersQuerySchema = z.object({
  letters: z.string()
    .describe('Text contained in the email address, the first name or the last name, whatever the case.'),
  notInProjectId: z.uuid().optional()
    .describe('Leave out the owner and the members of this project.'),
})

export const GetAllUsersQuerySchema = z.object({
  adminRoles: RoleNameCsvSchema
    .optional()
    .describe('Comma-separated names of administration roles the users all have.'),
  adminRoleIds: UuidOrCsvUuidSchema
    .optional()
    .describe('Comma-separated IDs of administration roles the users all have.'),
  memberOfIds: UuidOrCsvUuidSchema
    .optional()
    .describe('Comma-separated IDs of projects the users all own or are a member of.'),
  relationType: z.enum(['OR', 'AND'])
    .optional()
    .describe('Whether the users match all the filters (AND, default) or at least one (OR).'),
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
