import { z } from 'zod'
import { longestEnvironmentName, projectStatus } from '../utils/const.js'
import { AtDatesToStringExtend, CoerceBooleanSchema, permissionLevelSchema } from './_utils.js'
import { RepoSchema } from './repository.js'
import { ProjectRoleSchema } from './role.js'
import { MemberSchema, UserSchema } from './user.js'

export const descriptionMaxLength = 280

export const projectNameMaxLength = 20

export const ProjectStatusSchema = z.enum(projectStatus)

const ProjectEnvironmentSchema = z.object({
  id: z.string()
    .uuid(),
  name: z.string()
    .regex(/^[a-z0-9]+$/)
    .min(2)
    .max(longestEnvironmentName),
  slug: z.string()
    .regex(/^[a-z0-9]+$/),
  projectId: z.string()
    .uuid(),
  stageId: z.string().uuid(),
  clusterId: z.string()
    .uuid(),
  permissions: z.array(z.object({
    id: z.string()
      .uuid(),
    userId: z.string()
      .uuid(),
    environmentId: z.string()
      .uuid(),
    level: z.union([
      z.string(),
      z.number()
        .int()
        .nonnegative()
        .max(2),
    ]),
  })),
})

export const ProjectSchema = z.object({
  // ProjectInfos
  repositories: RepoSchema.array(),
  environments: ProjectEnvironmentSchema.array(),
})

export const ProjectSchemaV2 = z.object({
  clusterIds: z.string().uuid().array(),
  name: z.string()
    .min(2)
    .max(projectNameMaxLength)
    .regex(/^[a-z0-9]+$/),
  slug: z.string(),
  description: z.string()
    .max(descriptionMaxLength)
    .optional(),
  status: ProjectStatusSchema,
  locked: CoerceBooleanSchema,
  limitless: CoerceBooleanSchema,
  hprodCpu: z.coerce.number<number>().gte(0),
  hprodGpu: z.coerce.number<number>().gte(0),
  hprodMemory: z.coerce.number<number>().gte(0),
  prodCpu: z.coerce.number<number>().gte(0),
  prodGpu: z.coerce.number<number>().gte(0),
  prodMemory: z.coerce.number<number>().gte(0),

  id: z.string()
    .uuid(),
  members: MemberSchema
    .array(),
  ownerId: z.string()
    .uuid(),
  owner: UserSchema
    .omit({ adminRoleIds: true }),
  roles: ProjectRoleSchema
    .array(),
  everyonePerms: permissionLevelSchema,
  lastSuccessProvisionningVersion: z.string()
    .nullable(),
})
  .extend(AtDatesToStringExtend)

export const CreateProjectBodySchema = ProjectSchemaV2.pick({
  name: true,
  description: true,
  limitless: true,
  hprodCpu: true,
  hprodGpu: true,
  hprodMemory: true,
  prodCpu: true,
  prodGpu: true,
  prodMemory: true,
})

export const BulkActionProjectBodySchema = z.object({
  action: z.enum(['archive', 'lock', 'unlock', 'replay']),
  projectIds: z.uuid().array().or(z.literal('all')),
})

export const ListProjectsQuerySchema = ProjectSchemaV2
  .pick({
    id: true,
    name: true,
    status: true,
    locked: true,
    description: true,
    lastSuccessProvisionningVersion: true,
  })
  .extend({
    statusIn: z.string(),
    statusNotIn: z.string(),
    filter: z.enum(['owned', 'member', 'all']),
    search: z.string(),
  })
  .partial()

export const UpdateProjectBodySchema = ProjectSchemaV2
  .pick({
    description: true,
    everyonePerms: true,
    locked: true,
    ownerId: true,
    limitless: true,
    hprodMemory: true,
    hprodCpu: true,
    hprodGpu: true,
    prodMemory: true,
    prodCpu: true,
    prodGpu: true,
  })
  .partial()

export const ProjectSecretsSchema = z.record(z.string(), z.record(z.string(), z.string()))

export type Project = z.infer<typeof ProjectSchema>
export type ProjectV2 = z.infer<typeof ProjectSchemaV2>
export type CreateProjectBody = z.infer<typeof CreateProjectBodySchema>
export type UpdateProjectBody = z.infer<typeof UpdateProjectBodySchema>
export type BulkActionProjectBody = z.infer<typeof BulkActionProjectBodySchema>
export type ListProjectsQuery = z.infer<typeof ListProjectsQuerySchema>
export type ProjectSecrets = z.infer<typeof ProjectSecretsSchema>
