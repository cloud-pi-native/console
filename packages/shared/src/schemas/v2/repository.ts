import { z } from 'zod'
import { invalidGitUrl, missingCredentials } from '../../utils/const.js'
import { RepoSchema } from '../repository.js'

// Schémas d'écriture des dépôts pour l'API v2 (backend). projectId provient
// toujours du chemin, jamais du corps.

// « Parse, don't validate » : collapser le tri-état d'entrée (url | '' | undefined) en
// une valeur exacte `'' | url` dès le boundary. La colonne DB est `String @default("")`
// (non nullable), donc le modèle en aval manipule toujours une chaîne, jamais `undefined`.
const externalRepoUrlSchema = z.string()
  .regex(/^https:\/\/.*\.git$/, { message: invalidGitUrl })
  .url({ message: 'Url invalide' })
  .or(z.literal(''))
  .optional()
  .transform(externalRepoUrl => externalRepoUrl ?? '')

// Champs persistés d'un dépôt, hors credentials et hors caractère privé.
// « Parse, don't validate » : appliquer les défauts de déploiement ArgoCD au boundary
// (une bonne fois), pour que le reste du code manipule des chaînes concrètes plutôt
// qu'un `undefined`/'' à re-défaulter à chaque lecture.
const RepositoryWriteBaseSchema = z.object({
  internalRepoName: RepoSchema.shape.internalRepoName,
  externalRepoUrl: externalRepoUrlSchema
    .describe('URL of the source Git repository to mirror. Empty for a repository without source.'),
  isInfra: z.boolean()
    .describe('Whether the repository holds deployment manifests.'),
  deployRevision: z.string().optional().transform(deployRevision => deployRevision || 'HEAD')
    .describe('Branch, tag or commit to deploy. HEAD by default.'),
  deployPath: z.string().optional().transform(deployPath => deployPath || '.')
    .describe('Directory to deploy. Root of the repository by default.'),
  helmValuesFiles: z.string().default('')
    .describe('Comma-separated Helm values files, relative to the deployed directory. "<env>" stands for the environment name, and the last file overrides the others.'),
})

// Union discriminée sur `isPrivate` : dans le type, les credentials sont portés par le
// dépôt privé et absents d'un dépôt public. Un dépôt public ne peut pas transporter
// de token au-delà du boundary (zod retire les clés inconnues de la branche publique).
export const CreateRepositoryBodySchema = z.discriminatedUnion('isPrivate', [
  RepositoryWriteBaseSchema.extend({
    isPrivate: z.literal(false)
      .describe('Whether the source repository requires credentials.'),
  }),
  RepositoryWriteBaseSchema.extend({
    isPrivate: z.literal(true)
      .describe('Whether the source repository requires credentials.'),
    externalUserName: z.string().default('')
      .describe('User name of the source repository. Required without a token.'),
    externalToken: z.string().default('')
      .describe('Access token used to clone the source repository. Required without a user name.'),
  }),
])
  // Un dépôt privé exige au moins un des deux credentials, et non les deux.
  .refine(
    repository => !repository.isPrivate || Boolean(repository.externalUserName || repository.externalToken),
    { message: missingCredentials, path: ['externalUserName'] },
  )

// Champs modifiables d'un dépôt (internalRepoName exclu : non modifiable après création).
export const UpdateRepositoryBodySchema = RepoSchema.pick({
  externalRepoUrl: true,
  isPrivate: true,
  externalToken: true,
  externalUserName: true,
  isInfra: true,
  deployRevision: true,
  deployPath: true,
  helmValuesFiles: true,
}).partial()

export const SyncRepositoryBodySchema = z.discriminatedUnion('syncAllBranches', [
  z.object({
    syncAllBranches: z.literal(true)
      .describe('Whether to synchronize every branch, or only the given one.'),
  }),
  z.object({
    syncAllBranches: z.literal(false)
      .describe('Whether to synchronize every branch, or only the given one.'),
    branchName: z.string().min(1, { message: 'branchName est requis lorsque syncAllBranches vaut false' })
      .describe('Branch to synchronize.'),
  }),
])

export type CreateRepositoryBody = z.infer<typeof CreateRepositoryBodySchema>
export type CreateRepositoryBodyInput = z.input<typeof CreateRepositoryBodySchema>
export type UpdateRepositoryBody = z.infer<typeof UpdateRepositoryBodySchema>
export type SyncRepositoryBody = z.infer<typeof SyncRepositoryBodySchema>
