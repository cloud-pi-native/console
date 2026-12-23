import { z } from 'zod'
import { permissionLevelSchema } from './_utils.js'

export const RoleNameSchema = z.string().max(30)

export const RoleSchema = z.object({
  id: z.string().uuid(),
  name: RoleNameSchema,
  permissions: permissionLevelSchema,
  position: z.number().min(0),
  type: z.string().optional(),
})

export const ProjectRoleSchema = RoleSchema.extend({
  projectId: z.string().uuid(),
  oidcGroup: z.string().optional(),
})

export const AdminRoleSchema = RoleSchema.extend({
  oidcGroup: z.string(),
  type: z.string().optional().default('managed'),
})

export const RoleNameCsvSchema = z.string()
  .refine((value) => {
    return !value.split(',').some(name => !RoleNameSchema.safeParse(name).success)
  })
  .transform(value => value.split(','))

export const CreateProjectRoleBodySchema = ProjectRoleSchema.omit({ position: true, id: true, projectId: true }).extend({ permissions: permissionLevelSchema.default('0') })

export const PatchProjectRolesBodySchema = ProjectRoleSchema.omit({ projectId: true }).partial().required({ id: true }).array()

export const CreateAdminRoleBodySchema = AdminRoleSchema.pick({ name: true })

// Zod 4 applies the default of a missing optional field: drop it, or a patch
// without a type would turn the role into a managed one.
export const PatchAdminRolesBodySchema = AdminRoleSchema.extend({ type: z.string() }).partial({ name: true, permissions: true, position: true, oidcGroup: true, type: true }).array()

export const RoleMemberCountsSchema = z.record(z.string(), z.number().min(0))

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
