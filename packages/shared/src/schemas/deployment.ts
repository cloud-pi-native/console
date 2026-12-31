import { z } from 'zod'
import { longestDeploymentName } from '../utils/const.js'
import { AtDatesToStringExtend } from './_utils.js'
import { EnvironmentSchema } from './environment.js'
import { RepoSchema } from './repository.js'

const DeploymentSourceType = z.enum(['git', 'oci'])

const internalValueSourceFields = {
  path: z.string()
    .describe('Path of the values file, relative to the deployed directory.'),
}

const externalValueSourceFields = {
  path: z.string()
    .describe('Path of the values file, relative to the root of the external repository.'),
}

// The external repository is declared once per deployment source; every external
// value source resolves its path against it as `$<ref>/<path>`.
const externalValuesRefFields = {
  ref: z.string().min(1, 'Les values externes doivent avoir un nom de référence')
    .describe('Short name given to the repository in Argo CD, used as "$ref" in the paths.'),
  targetRevision: z.string().default('')
    .describe('Branch, tag or commit to read. HEAD when empty.'),
  repositoryId: z.uuid('Les values externes doivent référencer un dépôt')
    .describe('ID of the repository holding the values files.'),
}

export const DeploymentExternalValuesRefSchema = z.object({
  id: z.uuid()
    .describe('ID of the reference.'),
  ...externalValuesRefFields,
})

export const WritableDeploymentExternalValuesRefSchema = z.object(externalValuesRefFields)

export const DeploymentInternalValueSourceSchema = z.object({
  id: z.uuid()
    .describe('ID of the values file.'),
  order: z.number().int()
    .describe('Position of the file: the highest one overrides the others.'),
  ...internalValueSourceFields,
})

export const DeploymentExternalValueSourceSchema = z.object({
  id: z.uuid()
    .describe('ID of the values file.'),
  order: z.number().int()
    .describe('Position of the file: the highest one overrides the others.'),
  ...externalValueSourceFields,
})

const TypedDeploymentInternalValueSourceSchema = DeploymentInternalValueSourceSchema.extend({ type: z.literal('internal').describe('File of the deployed repository.') })

export const DeploymentValueSourceSchema = z.discriminatedUnion('type', [
  TypedDeploymentInternalValueSourceSchema,
  DeploymentExternalValueSourceSchema.extend({ type: z.literal('external').describe('File of the external repository.') }),
])

export const DeploymentSourceBaseSchema = z.object({
  id: z.uuid()
    .describe('ID of the source.'),
  deploymentId: z.uuid()
    .describe('ID of the deployment the source belongs to.'),
  repositoryId: z.uuid()
    .describe('ID of the repository to deploy.'),
  type: DeploymentSourceType
    .describe('Kind of source: Git repository or OCI registry.'),
  repository: RepoSchema
    .describe('Repository to deploy.'),
  // Optional deployment settings
  targetRevision: z.string().optional()
    .describe('Branch, tag or commit to deploy. HEAD when empty.'),
  path: z.string().optional()
    .describe('Directory to deploy. Root of the repository when empty.'),
  helmValuesFiles: z.string().optional()
    .describe('Comma-separated Helm values files, relative to the deployed directory. The last one overrides the others.'),
}).extend(AtDatesToStringExtend)

// `useExternalValues` tags which value sources a deployment source may hold: the
// external ref, and external entries resolving against it, only exist when true.
export const DeploymentSourceSchema = z.discriminatedUnion('useExternalValues', [
  DeploymentSourceBaseSchema.extend({
    useExternalValues: z.literal(false)
      .describe('Whether the source also reads values files from another repository.'),
    valueSources: TypedDeploymentInternalValueSourceSchema.array()
      .describe('Helm values files, by increasing priority: the last one overrides the others.'),
  }),
  DeploymentSourceBaseSchema.extend({
    useExternalValues: z.literal(true)
      .describe('Whether the source also reads values files from another repository.'),
    externalValuesRef: DeploymentExternalValuesRefSchema
      .describe('Repository holding the external values files.'),
    valueSources: DeploymentValueSourceSchema.array()
      .describe('Helm values files, by increasing priority: the last one overrides the others.'),
  }),
])

export const DeploymentSchema = z.object({
  id: z.uuid()
    .describe('ID of the deployment.'),
  name: z.string()
    .regex(/^[a-z0-9]+$/)
    .min(2)
    .max(longestDeploymentName)
    .describe('Name of the deployment.'),
  projectId: z.uuid()
    .describe('ID of the project the deployment belongs to.'),
  environmentId: z.uuid()
    .describe('ID of the environment to deploy to.'),
  autosync: z.boolean()
    .describe('Whether Argo CD applies the changes of the repositories automatically.'),
  group: z.string()
    .max(100)
    .optional()
    .describe('Group or stream name for organizing deployments. Used for grouping deployments in the UI.'),
  environment: EnvironmentSchema
    .describe('Environment to deploy to.'),
  deploymentSources: DeploymentSourceSchema.array()
    .describe('Repositories to deploy, with their settings.'),
}).extend(AtDatesToStringExtend)

const CreateInternalValueSourceSchema = z.object({ type: z.literal('internal').describe('File of the deployed repository.'), ...internalValueSourceFields })
const CreateExternalValueSourceSchema = z.object({ type: z.literal('external').describe('File of the external repository.'), ...externalValueSourceFields })
const UpdateInternalValueSourceSchema = CreateInternalValueSourceSchema.extend({ id: z.uuid().optional().describe('ID of the values file. Omit it to add a new file.') })
const UpdateExternalValueSourceSchema = CreateExternalValueSourceSchema.extend({ id: z.uuid().optional().describe('ID of the values file. Omit it to add a new file.') })

export const CreateDeploymentValueSourceSchema = z.discriminatedUnion('type', [CreateInternalValueSourceSchema, CreateExternalValueSourceSchema])
export const UpdateDeploymentValueSourceSchema = z.discriminatedUnion('type', [UpdateInternalValueSourceSchema, UpdateExternalValueSourceSchema])

const WritableDeploymentSourceBaseSchema = DeploymentSourceBaseSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  deploymentId: true,
  repository: true,
})

// First-class writable deployment source schemas, tagged like DeploymentSourceSchema:
// parsing proves the ref is present whenever external entries are.
// CreateDeploymentBodySchema / UpdateDeploymentBodySchema compose these.
export const CreateDeploymentSourceSchema = z.discriminatedUnion('useExternalValues', [
  WritableDeploymentSourceBaseSchema.extend({
    useExternalValues: z.literal(false)
      .describe('Whether the source also reads values files from another repository.'),
    valueSources: CreateInternalValueSourceSchema.array().default([])
      .describe('Helm values files, by increasing priority: the last one overrides the others.'),
  }),
  WritableDeploymentSourceBaseSchema.extend({
    useExternalValues: z.literal(true)
      .describe('Whether the source also reads values files from another repository.'),
    externalValuesRef: WritableDeploymentExternalValuesRefSchema
      .describe('Repository holding the external values files.'),
    valueSources: CreateDeploymentValueSourceSchema.array().default([])
      .describe('Helm values files, by increasing priority: the last one overrides the others.'),
  }),
])

export const UpdateDeploymentSourceSchema = z.discriminatedUnion('useExternalValues', [
  WritableDeploymentSourceBaseSchema.extend({
    id: z.uuid().optional()
      .describe('ID of the source. Omit it to add a new source.'),
    useExternalValues: z.literal(false)
      .describe('Whether the source also reads values files from another repository.'),
    valueSources: UpdateInternalValueSourceSchema.array().default([])
      .describe('Helm values files, by increasing priority: the last one overrides the others.'),
  }),
  WritableDeploymentSourceBaseSchema.extend({
    id: z.uuid().optional()
      .describe('ID of the source. Omit it to add a new source.'),
    useExternalValues: z.literal(true)
      .describe('Whether the source also reads values files from another repository.'),
    externalValuesRef: WritableDeploymentExternalValuesRefSchema
      .describe('Repository holding the external values files.'),
    valueSources: UpdateDeploymentValueSourceSchema.array().default([])
      .describe('Helm values files, by increasing priority: the last one overrides the others.'),
  }),
])

export const CreateDeploymentBodySchema = DeploymentSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  environment: true,
  group: true,
}).extend({
  deploymentSources: CreateDeploymentSourceSchema.array().min(1, 'Au moins une source de déploiement est requise')
    .describe('Repositories to deploy, with their settings.'),
})

export const UpdateDeploymentBodySchema = CreateDeploymentBodySchema.extend({
  group: z.string()
    .max(100)
    .optional()
    .describe('Group or stream name for organizing deployments.'),
  deploymentSources: UpdateDeploymentSourceSchema.array().min(1, 'Au moins une source de déploiement est requise')
    .describe('Repositories to deploy, with their settings. The sources left out are deleted.'),
})

export type DeploymentInternalValueSource = z.infer<typeof DeploymentInternalValueSourceSchema>
export type DeploymentExternalValueSource = z.infer<typeof DeploymentExternalValueSourceSchema>
export type DeploymentExternalValuesRef = z.infer<typeof DeploymentExternalValuesRefSchema>
export type WritableDeploymentExternalValuesRef = z.infer<typeof WritableDeploymentExternalValuesRefSchema>
export type DeploymentValueSource = z.infer<typeof DeploymentValueSourceSchema>
export type DeploymentSource = z.infer<typeof DeploymentSourceSchema>
export type CreateDeploymentValueSource = z.infer<typeof CreateDeploymentValueSourceSchema>
export type UpdateDeploymentValueSource = z.infer<typeof UpdateDeploymentValueSourceSchema>
export type UpdateDeploymentInternalValueSource = z.infer<typeof UpdateInternalValueSourceSchema>
export type CreateDeploymentSource = z.infer<typeof CreateDeploymentSourceSchema>
export type UpdateDeploymentSource = z.infer<typeof UpdateDeploymentSourceSchema>
export type Deployment = z.infer<typeof DeploymentSchema>
export type CreateDeploymentBody = z.infer<typeof CreateDeploymentBodySchema>
export type UpdateDeploymentBody = z.infer<typeof UpdateDeploymentBodySchema>
