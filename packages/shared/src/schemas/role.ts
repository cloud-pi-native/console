import { z } from 'zod'
import { permissionLevelSchema } from './_utils.js'

export const RoleNameSchema = z.string().max(30)

export const RoleSchema = z.object({
  id: z.string().uuid()
    .describe('ID of the role.'),
  name: RoleNameSchema
    .describe('Name of the role.'),
  permissions: permissionLevelSchema
    .describe('Permissions the role grants, as the decimal value of a bit field.'),
  position: z.number().min(0)
    .describe('Position of the role in the list, from 0.'),
  type: z.string().optional()
    .describe('How the members are managed: "managed" by the console, "external" by the identity provider, or "global" for every user. Prefixed with "system:" for a built-in role.'),
})

export const ProjectRoleSchema = RoleSchema.extend({
  projectId: z.string().uuid()
    .describe('ID of the project the role belongs to.'),
  oidcGroup: z.string().optional()
    .describe('Keycloak group of the role, relative to the group of the project.'),
})

export const AdminRoleSchema = RoleSchema.extend({
  oidcGroup: z.string()
    .describe('Path of the Keycloak group of the role. Empty when there is none.'),
  type: z.string().optional().default('managed')
    .describe('How the members are managed: "managed" by the console, "external" by the identity provider, or "global" for every user. Prefixed with "system:" for a built-in role.'),
})

export const RoleNameCsvSchema = z.string()
  .refine((value) => {
    return !value.split(',').some(name => !RoleNameSchema.safeParse(name).success)
  })
  .transform(value => value.split(','))

export const CreateProjectRoleBodySchema = ProjectRoleSchema.omit({ position: true, id: true, projectId: true }).extend({ permissions: permissionLevelSchema.default('0').describe('Permissions the role grants, as the decimal value of a bit field.') })

export const PatchProjectRolesBodySchema = ProjectRoleSchema.omit({ projectId: true }).partial().required({ id: true }).array()

export const CreateAdminRoleBodySchema = AdminRoleSchema.pick({ name: true })

// Zod 4 applies the default of a missing optional field: drop it, or a patch
// without a type would turn the role into a managed one.
export const PatchAdminRolesBodySchema = AdminRoleSchema.extend({ type: z.string().describe('How the members are managed: "managed" by the console, "external" by the identity provider, or "global" for every user. Prefixed with "system:" for a built-in role.') }).partial({ name: true, permissions: true, position: true, oidcGroup: true, type: true }).array()

export const RoleMemberCountsSchema = z.record(z.string(), z.number().min(0))
  .describe('Number of members of each role, by role ID.')

export type Role = z.infer<typeof RoleSchema>
export type RoleBigint = Omit<z.infer<typeof RoleSchema>, 'permissions'> & { permissions: bigint }
export type AdminRole = z.infer<typeof AdminRoleSchema>
export type ProjectRole = z.infer<typeof ProjectRoleSchema>
export type ProjectRoleBigint = Omit<z.infer<typeof ProjectRoleSchema>, 'permissions'> & { permissions: bigint }
export type CreateProjectRoleBody = z.infer<typeof CreateProjectRoleBodySchema>
export type PatchProjectRolesBody = z.infer<typeof PatchProjectRolesBodySchema>
export type CreateAdminRoleBody = z.infer<typeof CreateAdminRoleBodySchema>
export type PatchAdminRolesBody = z.infer<typeof PatchAdminRolesBodySchema>
export type RoleMemberCounts = z.infer<typeof RoleMemberCountsSchema>
