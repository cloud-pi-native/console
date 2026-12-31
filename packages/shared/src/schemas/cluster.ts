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
  id: z.uuid()
    .describe('ID of the cluster.'),
  label: ClusterLabelSchema
    .describe('Name of the cluster, unique in the console.'),
  infos: z.string()
    .max(1000)
    .optional()
    .nullable()
    .transform(value => value ?? '')
    .pipe(z.string())
    .describe('Free text shown to the users who can deploy to the cluster.'),
  clusterResources: z.boolean()
    .describe('Whether Argo CD may manage cluster-scoped resources, not only namespaced ones.'),
  privacy: ClusterPrivacySchema
    .describe('"public" clusters are open to every project, "dedicated" ones to the associated projects only.'),
  zoneId: z.uuid()
    .describe('ID of the zone the cluster belongs to.'),
  stageIds: z.uuid()
    .array()
    .describe('IDs of the stages allowed to use the cluster.'),
  cpu: z.coerce.number<number>().gte(0)
    .describe('CPU available to the environments, in cores: 0.1 is 100 millicores.'),
  gpu: z.coerce.number<number>().gte(0)
    .describe('GPU available to the environments, in units: 0.1 is a tenth of a GPU.'),
  memory: z.coerce.number<number>().gte(0)
    .describe('Memory available to the environments, in GiB.'),
})

export const KubeconfigSchema = z.object({
  user: z.object({
    username: z.string()
      .optional()
      .describe('User name, for basic authentication.'),
    password: z.string()
      .optional()
      .describe('Password, for basic authentication.'),
    keyData: z.string()
      .optional()
      .describe('Private key of the client certificate, in base64.'),
    certData: z.string()
      .optional()
      .describe('Client certificate, in base64.'),
    token: z.string()
      .optional()
      .describe('Bearer token.'),
  })
    .describe('Credentials used to connect to the cluster. Always empty in a response. Sent empty on update, the stored credentials are kept.'),
  cluster: z.object({
    server: z.string()
      .optional()
      .describe('URL of the Kubernetes API server.'),
    tlsServerName: z.string()
      .describe('Server name checked against the certificate of the API server.'),
    skipTLSVerify: z.boolean()
      .optional()
      .describe('Whether to skip the verification of the server certificate. Insecure.'),
    caData: z.string()
      .optional()
      .describe('Certificate authority of the API server, in base64.'),
  })
    .describe('Kubernetes API server to connect to.'),
})

export const ClusterDetailsSchema = CleanedClusterSchema.merge(z.object({
  projectIds: z.uuid()
    .array()
    .optional()
    .describe('IDs of the projects allowed to use a dedicated cluster.'),
  kubeconfig: KubeconfigSchema
    .describe('Connection settings of the cluster.'),
}))

export const ClusterUsageSchema = z.object({
  cpu: z.number()
    .describe('CPU allocated to the environments of the cluster, in cores: 0.1 is 100 millicores.'),
  gpu: z.number()
    .describe('GPU allocated to the environments of the cluster, in units: 0.1 is a tenth of a GPU.'),
  memory: z.number()
    .describe('Memory allocated to the environments of the cluster, in GiB.'),
})

export const CreateClusterBodySchema = ClusterDetailsSchema.omit({ id: true })

export const UpdateClusterBodySchema = CreateClusterBodySchema.partial()

export const DeleteClusterQuerySchema = z.object({
  force: CoerceBooleanSchema.optional()
    .describe('Also delete the environments deployed on the cluster. Otherwise, the deletion is refused if there are any.'),
})

export const ClusterAssociatedEnvironmentsSchema = z.array(z.object({
  // TODO: Remettre `ProjectSchemaV2.shape.name` mais attention aux projets non compatibles
  project: z.string()
    .describe('Name of the project the environment belongs to.'),
  name: EnvironmentSchema.shape.name,
  owner: UserSchema.shape.email.optional()
    .describe('Email address of the project owner.'),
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
