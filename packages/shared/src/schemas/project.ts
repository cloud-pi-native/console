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
  clusterIds: z.string().uuid().array()
    .describe('IDs of the clusters dedicated to the project.'),
  name: z.string()
    .min(2)
    .max(projectNameMaxLength)
    .regex(/^[a-z0-9]+$/)
    .describe('Name of the project.'),
  slug: z.string()
    .describe('Unique identifier of the project derived from its name, used in the external services.'),
  description: z.string()
    .max(descriptionMaxLength)
    .optional()
    .describe('Description of the project.'),
  status: ProjectStatusSchema
    .describe('State of the last provisioning in the external services, or "archived".'),
  locked: CoerceBooleanSchema
    .describe('Whether the project and its resources are protected against changes.'),
  limitless: CoerceBooleanSchema
    .describe('Whether the environments can exceed the resource limits of the project.'),
  hprodCpu: z.coerce.number<number>().gte(0)
    .describe('CPU limit of the non-production environments, in cores.'),
  hprodGpu: z.coerce.number<number>().gte(0)
    .describe('GPU limit of the non-production environments, in units.'),
  hprodMemory: z.coerce.number<number>().gte(0)
    .describe('Memory limit of the non-production environments, in GiB.'),
  prodCpu: z.coerce.number<number>().gte(0)
    .describe('CPU limit of the production environments, in cores.'),
  prodGpu: z.coerce.number<number>().gte(0)
    .describe('GPU limit of the production environments, in units.'),
  prodMemory: z.coerce.number<number>().gte(0)
    .describe('Memory limit of the production environments, in GiB.'),

  id: z.string()
    .uuid()
    .describe('ID of the project.'),
  members: MemberSchema
    .array()
    .describe('Members of the project and their roles.'),
  ownerId: z.string()
    .uuid()
    .describe('ID of the user who owns the project.'),
  owner: UserSchema
    .omit({ adminRoleIds: true })
    .describe('User who owns the project.'),
  roles: ProjectRoleSchema
    .array()
    .describe('Roles of the project.'),
  everyonePerms: permissionLevelSchema
    .describe('Permissions every member has whatever their roles, as the decimal value of a bit field.'),
  lastSuccessProvisionningVersion: z.string()
    .nullable()
    .describe('Version of the console that last provisioned the project successfully.'),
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
  action: z.enum(['archive', 'lock', 'unlock', 'replay'])
    .describe('Action to apply to the projects.'),
  projectIds: z.uuid().array().or(z.literal('all'))
    .describe('IDs of the projects, or "all".'),
})

export const ListProjectsQuerySchema = ProjectSchemaV2
  .pick({
    id: true,
    name: true,
    status: true,
    locked: true,
  })
  .extend({
    description: ProjectSchemaV2.shape.description
      .describe('Text the description contains.'),
    lastSuccessProvisionningVersion: ProjectSchemaV2.shape.lastSuccessProvisionningVersion
      .describe('Version of the console that last provisioned the projects: "last" for the current one, "outdated" for any other, or an exact version.'),
    statusIn: z.string()
      .describe('Comma-separated statuses to include. Ignored when "status" is set.'),
    statusNotIn: z.string()
      .describe('Comma-separated statuses to exclude. Ignored when "status" or "statusIn" is set.'),
    filter: z.enum(['owned', 'member', 'all'])
      .describe('Projects the caller owns, those they own or are a member of (default), or all of them.'),
    search: z.string()
      .describe('Text contained in the project name or in the email address of its owner.'),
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
  .describe('Secrets of the project, by service then by name.')

export type Project = z.infer<typeof ProjectSchema>
export type ProjectV2 = z.infer<typeof ProjectSchemaV2>
export type CreateProjectBody = z.infer<typeof CreateProjectBodySchema>
export type UpdateProjectBody = z.infer<typeof UpdateProjectBodySchema>
export type BulkActionProjectBody = z.infer<typeof BulkActionProjectBodySchema>
export type ListProjectsQuery = z.infer<typeof ListProjectsQuerySchema>
export type ProjectSecrets = z.infer<typeof ProjectSecretsSchema>
