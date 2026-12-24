import { z } from 'zod'
import { defaultBranchName, forbiddenRepoNames, invalidGitUrl, invalidInternalRepoName, missingCredentials } from '../utils/const.js'
import { AtDatesToStringExtend } from './_utils.js'

export const RepoSchema = z.object({
  id: z.string()
    .uuid()
    .describe('ID of the repository.'),
  internalRepoName: z.string()
    .min(2, { message: 'Longueur minimum 2 caractères' })
    .max(20, { message: 'Longueur maximum 20 caractères' })
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, { message: invalidInternalRepoName })
    .refine(name => !forbiddenRepoNames.includes(name.toLowerCase()), {
      message: `Le nom du dépôt choisi est inclus dans la liste d'exclusion: ${forbiddenRepoNames.join(', ')}`,
    })
    .describe('Name of the repository in the GitLab of the platform.'),
  externalRepoUrl: z.string()
    .regex(/^https:\/\/.*\.git$/, { message: invalidGitUrl })
    .url({ message: 'Url invalide' })
    .or(z.literal(''))
    .optional()
    .describe('URL of the source Git repository to mirror. Empty for a repository without source.'),
  isPrivate: z.boolean()
    .describe('Whether the source repository requires credentials.'),
  isInfra: z.boolean()
    .describe('Whether the repository holds deployment manifests.'),
  externalUserName: z.string()
    .optional()
    .describe('User name of the credentials of the source repository.'),
  externalToken: z.string()
    .optional()
    .describe('Access token used to clone the source repository.'),
  projectId: z.string()
    .uuid()
    .describe('ID of the project the repository belongs to.'),
  branchName: z.string()
    .default(defaultBranchName)
    .describe('Last branch synchronized on its own.'),
  // Optional deployment settings for infra repositories
  deployRevision: z.string().optional()
    .describe('Branch, tag or commit to deploy. HEAD when empty.'),
  deployPath: z.string().optional()
    .describe('Directory to deploy. Root of the repository when empty.'),
  helmValuesFiles: z.string().optional()
    .describe('Comma-separated Helm values files, relative to the deployed directory. "<env>" stands for the environment name, and the last file overrides the others.'),
}).extend(AtDatesToStringExtend)

// To only use in frontend form
export const RepoFormSchema = RepoSchema
  .omit({ createdAt: true, updatedAt: true })
  .extend({ isStandalone: z.boolean() })

export const UpdateRepoFormSchema = RepoFormSchema
  .refine(
    ({ isPrivate, externalToken, externalUserName }) => {
      if (isPrivate) {
        if (!externalToken && !externalUserName) return false
        return true
      }
      return true
    },
    { message: missingCredentials, path: ['credentials'] },
  )
  .refine(({ isStandalone, externalRepoUrl }) => {
    if (!isStandalone && !externalRepoUrl) {
      return false
    }
    return true
  }, { message: 'Veuillez renseignez l\'url du dépôt externe', path: ['externalRepoUrl'] })

export const CreateRepoFormSchema = RepoFormSchema
  .omit({ id: true, projectId: true })
  .refine(({ isPrivate, externalToken, externalUserName }) => {
    if (isPrivate) {
      if (!externalToken && !externalUserName) return false
      return true
    }
    return true
  }, { message: missingCredentials, path: ['credentials'] })
  .refine(({ isStandalone, externalRepoUrl }) => {
    if (!isStandalone && !externalRepoUrl) {
      return false
    }
    return true
  }, { message: 'Veuillez renseignez l\'url du dépôt externe', path: ['externalRepoUrl'] })

export type Repo = z.infer<typeof RepoSchema>
