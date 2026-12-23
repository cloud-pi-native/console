import { z } from 'zod'
import { CoerceBooleanSchema } from './_utils.js'
import { EnvironmentSchema } from './environment.js'
import { UserSchema } from './user.js'

export const ClusterPrivacySchema = z.enum(['public', 'dedicated'])

export const clusterLabelValidationMessage = 'Le nom du cluster doit contenir uniquement des lettres minuscules, des chiffres et des traits d’union, et commencer et terminer par un caractère alphanumérique.'

const ClusterLabelSchema = z.string()
  .max(50, { message: 'Le nom du cluster ne doit pas dépasser 50 caractères' })
  .regex(/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/, { message: clusterLabelValidationMessage })

export const CleanedClusterSchema = z.object({
  id: z.string()
    .uuid(),
  label: ClusterLabelSchema,
  infos: z.string()
    .max(1000)
    .optional()
    .nullable()
    .transform(value => value ?? '')
    .pipe(z.string()),
  clusterResources: z.boolean(),
  privacy: ClusterPrivacySchema,
  zoneId: z.string()
    .uuid(),
  stageIds: z.string()
    .uuid()
    .array(),
  cpu: z.coerce.number<number>().gte(0),
  gpu: z.coerce.number<number>().gte(0),
  memory: z.coerce.number<number>().gte(0),
})

export const KubeconfigSchema = z.object({
  user: z.object({
    username: z.string()
      .optional(),
    password: z.string()
      .optional(),
    keyData: z.string()
      .optional(),
    certData: z.string()
      .optional(),
    token: z.string()
      .optional(),
  }),
  cluster: z.object({
    server: z.string()
      .optional(),
    tlsServerName: z.string(),
    skipTLSVerify: z.boolean()
      .optional(),
    caData: z.string()
      .optional(),
  }),
})

export const ClusterDetailsSchema = CleanedClusterSchema.merge(z.object({
  projectIds: z.string()
    .uuid()
    .array()
    .optional(),
  kubeconfig: KubeconfigSchema,
}))

export const ClusterUsageSchema = z.object({
  cpu: z.number(),
  gpu: z.number(),
  memory: z.number(),
})

export const CreateClusterBodySchema = ClusterDetailsSchema.omit({ id: true })

export const UpdateClusterBodySchema = CreateClusterBodySchema.partial()

export const DeleteClusterQuerySchema = z.object({
  force: CoerceBooleanSchema.optional(),
})

export const ClusterAssociatedEnvironmentsSchema = z.array(z.object({
  // TODO: Remettre `ProjectSchemaV2.shape.name` mais attention aux projets non compatibles
  project: z.string(),
  name: EnvironmentSchema.shape.name,
  owner: UserSchema.shape.email.optional(),
  cpu: EnvironmentSchema.shape.cpu,
  gpu: EnvironmentSchema.shape.gpu,
  memory: EnvironmentSchema.shape.memory,
}))

export type Cluster = z.infer<typeof CleanedClusterSchema>
export type ClusterDetails = z.infer<typeof ClusterDetailsSchema>
export type Kubeconfig = z.infer<typeof KubeconfigSchema>
export type CreateClusterBody = z.infer<typeof CreateClusterBodySchema>
export type UpdateClusterBody = z.infer<typeof UpdateClusterBodySchema>
export type DeleteClusterQuery = z.infer<typeof DeleteClusterQuerySchema>
export type CleanedCluster = z.infer<typeof CleanedClusterSchema>
export type ClusterUsage = z.infer<typeof ClusterUsageSchema>
export type ClusterAssociatedEnvironments = z.infer<typeof ClusterAssociatedEnvironmentsSchema>
