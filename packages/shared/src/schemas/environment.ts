import { z } from 'zod'
import { longestEnvironmentName } from '../utils/const.js'
import { AtDatesToStringExtend } from './_utils.js'

// Labels Kubernetes posés sur le namespace de l'environnement (chart dso-ns).
// Syntaxe : https://kubernetes.io/docs/concepts/overview/working-with-objects/labels/#syntax-and-character-set
export const environmentLabelsMaxCount = 5
const labelNameRegex = /^[a-z0-9](?:[-\w.]*[a-z0-9])?$/i
const labelPrefixRegex = /^[a-z0-9](?:[-a-z0-9]*[a-z0-9])?(?:\.[a-z0-9](?:[-a-z0-9]*[a-z0-9])?)*$/
// Préfixes réservés : Kubernetes et OpenShift (dont pod-security.kubernetes.io, qui pilote
// la Pod Security du namespace) et dso/, utilisé par la console pour ses propres labels.
const reservedLabelPrefixes = ['kubernetes.io', 'k8s.io', 'openshift.io']
const reservedLabelExactPrefixes = ['dso']

export function isReservedEnvironmentLabelKey(key: string): boolean {
  const slashIndex = key.indexOf('/')
  if (slashIndex === -1) return false
  const prefix = key.slice(0, slashIndex).toLowerCase()
  return reservedLabelExactPrefixes.includes(prefix)
    || reservedLabelPrefixes.some(reserved => prefix === reserved || prefix.endsWith(`.${reserved}`))
}

export function isValidEnvironmentLabelKey(key: string): boolean {
  // Kubernetes caps the prefix (DNS subdomain) at 253 chars and the name at 63;
  // there is no total-length cap (a 253-char prefix + '/' + 63-char name is valid).
  const parts = key.split('/')
  if (parts.length > 2) return false
  const name = parts.at(-1) ?? ''
  const prefix = parts.length === 2 ? parts[0] : undefined
  if (prefix !== undefined && (prefix.length > 253 || !labelPrefixRegex.test(prefix))) return false
  return name.length <= 63 && labelNameRegex.test(name)
}

export function isValidEnvironmentLabelValue(value: string): boolean {
  return value === '' || (value.length <= 63 && labelNameRegex.test(value))
}

export const EnvironmentLabelKeySchema = z.string()
  .refine(isValidEnvironmentLabelKey, {
    message: 'Clé de label invalide : [préfixe/]nom, nom de 63 caractères maximum (lettres, chiffres, -, _, .), préfixe au format DNS (253 caractères maximum)',
  })
  .refine(key => !isReservedEnvironmentLabelKey(key), {
    message: 'Clé de label réservée : les préfixes kubernetes.io, k8s.io, openshift.io et dso sont interdits',
  })

export const EnvironmentLabelValueSchema = z.string()
  .refine(isValidEnvironmentLabelValue, {
    message: 'Valeur de label invalide : 63 caractères maximum (lettres, chiffres, -, _, .), commençant et finissant par une lettre ou un chiffre',
  })

export const EnvironmentLabelsSchema = z.record(EnvironmentLabelKeySchema, EnvironmentLabelValueSchema)
  .refine(labels => Object.keys(labels).length <= environmentLabelsMaxCount, {
    message: `${environmentLabelsMaxCount} labels maximum par environnement`,
  })

export const EnvironmentSchema = z.object({
  id: z.string()
    .uuid()
    .describe('ID of the environment.'),
  name: z.string()
    .regex(/^[a-z0-9]+$/)
    .min(2)
    .max(longestEnvironmentName)
    .describe('Name of the environment, unique in the project.'),
  projectId: z.string()
    .uuid()
    .describe('ID of the project the environment belongs to.'),
  stageId: z.string().uuid()
    .describe('ID of the stage of the environment.'),
  clusterId: z.string()
    .uuid()
    .describe('ID of the cluster the environment is deployed on.'),
  cpu: z.coerce.number<number>().gte(0)
    .describe('CPU allocated to the environment, in cores: 0.1 is 100 millicores.'),
  gpu: z.coerce.number<number>().gte(0)
    .describe('GPU allocated to the environment, in units: 0.1 is a tenth of a GPU.'),
  memory: z.coerce.number<number>().gte(0)
    .describe('Memory allocated to the environment, in GiB.'),
  autosync: z.boolean()
    .describe('Whether Argo CD applies the changes of the repositories automatically.'),
  labels: EnvironmentLabelsSchema.default({})
    .describe('Kubernetes labels set on the namespace of the environment.'),
}).extend(AtDatesToStringExtend)

export const EnvironmentWithDeploymentsCountSchema = EnvironmentSchema.extend({
  deploymentsCount: z.number().int().gte(0)
    .describe('Number of deployments in the environment.'),
})

export const CreateEnvironmentBodySchema = EnvironmentSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  projectId: true,
})

export const UpdateEnvironmentBodySchema = EnvironmentSchema.pick({
  cpu: true,
  gpu: true,
  memory: true,
  autosync: true,
}).extend({
  // Absent : labels inchangés (clients de l'API qui ne connaissent pas encore le champ).
  labels: EnvironmentLabelsSchema.optional()
    .describe('Kubernetes labels set on the namespace of the environment. Unchanged when omitted.'),
})

export type EnvironmentLabels = z.infer<typeof EnvironmentLabelsSchema>
export type Environment = z.infer<typeof EnvironmentSchema>
export type EnvironmentWithDeploymentsCount = z.infer<typeof EnvironmentWithDeploymentsCountSchema>
export type CreateEnvironmentBody = z.infer<typeof CreateEnvironmentBodySchema>
export type UpdateEnvironmentBody = z.infer<typeof UpdateEnvironmentBodySchema>
