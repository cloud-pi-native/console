import type { MemberSchema, ProjectSchema } from '@gitbeaker/core'
import type { ProjectWithDetails } from './gitlab-datastore.service'
import { createHash } from 'node:crypto'
import { AccessLevel } from '@gitbeaker/core'
import { GitbeakerRequestError } from '@gitbeaker/requester-utils'
import { stringify } from 'yaml'
import { GitlabUsernameConflictError } from './gitlab-error'
import { TOPIC_PLUGIN_MANAGED, TOPIC_SYSTEM_MANAGED } from './gitlab.constants'

export type ProjectAccessLevel = Exclude<AccessLevel, (typeof AccessLevel)['ADMIN']>

export function getExternalRepoHost(externalRepoUrl: string | null | undefined): string | undefined {
  if (!externalRepoUrl) return undefined
  try {
    return new URL(externalRepoUrl).host
  } catch {
    return undefined
  }
}

export function hasFileContentChanged(file: { content_sha256?: string } | null | undefined, content: string): boolean {
  return file?.content_sha256 !== digestContent(content)
}

export function digestContent(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

export function generateUsername(email: string): string {
  const [localPart, domain = ''] = email.split('@')
  const sanitizedLocalPart = localPart.replaceAll(/[^\w-]/g, '')
  const sanitizedDomain = domain.replaceAll(/[^\w.-]/g, '-')
  return [sanitizedLocalPart, sanitizedDomain].filter(Boolean).join('-')
}

export function generateUsernameCandidates(email: string): string[] {
  const username = generateUsername(email)
  const legacyLocalPart = email.split('@')[0].replaceAll(/[^\w-]/g, '')
  return [username, legacyLocalPart]
}

// Whether a race collision names the username field specifically: only that
// case can be resolved by retrying the next username candidate.
export function isGitbeakerUsernameTaken(error: unknown): error is GitbeakerRequestError {
  if (!isGitbeakerRace(error)) return false
  const description = error.cause?.description
  if (typeof description === 'string') return /username has already been taken/i.test(description)
  if (description && typeof description === 'object') return 'username' in description
  return false
}

export interface EnsureUsernamesOptions {
  maxSuffixes: number
}

// Runs an idempotent user creation across username prefixes: on a username
// collision the lookup by email runs first (a racing instance may have created
// the same email), otherwise an incremental _N suffix is minted for the
// current prefix until `maxSuffixes`, and only then the next prefix is tried.
// Unlike `ensure`, a taken username does not converge on its holder: it is a
// different human, so the account is created under the next candidate
// instead. A non-username race reloads by email once and rethrows when that
// finds nothing; a non-collision error rethrows immediately.
export async function ensureUsernames<T>(
  user: { email: string, username?: string },
  create: (username: string) => Promise<T>,
  reloadByEmail: () => Promise<T | undefined>,
  { maxSuffixes }: EnsureUsernamesOptions,
): Promise<T> {
  const prefixes = [...new Set([user.username, ...generateUsernameCandidates(user.email)].filter((candidate): candidate is string => Boolean(candidate)))]
  let lastError: unknown
  for (const prefix of prefixes) {
    for (let suffix = 0; suffix <= maxSuffixes; suffix++) {
      const username = suffix === 0 ? prefix : `${prefix}_${suffix}`
      try {
        return await create(username)
      } catch (error) {
        if (!isGitbeakerRace(error)) throw error
        lastError = error
        const existing = await reloadByEmail()
        if (existing) return existing
        if (!isGitbeakerUsernameTaken(error)) throw error
      }
    }
  }
  // A GitLab 400 here is the username conflict that exhausted every candidate;
  // surface it as a 409 instead of a raw upstream failure.
  if (isGitbeakerUsernameTaken(lastError)) {
    throw new GitlabUsernameConflictError(`All GitLab username candidates are taken for ${user.email}`, 'ensureUser')
  }
  throw lastError
}

export function generateName(firstName: string | null, lastName: string | null): string {
  const parts = [firstName, lastName].filter(Boolean)
  return parts.length > 0 ? parts.join(' ') : 'User'
}

export function parseGroupPaths(rawGroupPaths: string): string[] {
  return rawGroupPaths
    .split(',')
    .map(path => path.trim())
    .filter(Boolean)
}

export function generateProjectRoleGroupPath(projectSlug: string, rawGroupPathSuffixes: string): Set<string> {
  return new Set(parseGroupPaths(rawGroupPathSuffixes).map(path => `/${projectSlug}${path}`))
}

export function generateAdminRoleMapping(
  roles: { id: string, oidcGroup: string }[],
  adminGroupPaths: string[],
  auditorGroupPaths: string[],
): { adminRoleIds: string[], auditorRoleIds: string[] } {
  const roleIdByOidcGroup = new Map(roles.map(r => [r.oidcGroup, r.id]))
  const resolveRoleIds = (paths: string[]) => [...new Set(paths.map(path => roleIdByOidcGroup.get(path)).filter((id): id is string => id !== undefined))]
  return {
    adminRoleIds: resolveRoleIds(adminGroupPaths),
    auditorRoleIds: resolveRoleIds(auditorGroupPaths),
  }
}

export function generateAccessLevelMapping(
  project: ProjectWithDetails,
  groupPaths: { reporter: Set<string>, developer: Set<string>, maintainer: Set<string> },
): Map<string, ProjectAccessLevel> {
  const getAccessLevelFromOidcGroup = (oidcGroup: string | null): ProjectAccessLevel | null => {
    if (!oidcGroup) return null
    if (groupPaths.maintainer.has(oidcGroup)) return AccessLevel.MAINTAINER
    if (groupPaths.developer.has(oidcGroup)) return AccessLevel.DEVELOPER
    if (groupPaths.reporter.has(oidcGroup)) return AccessLevel.REPORTER
    return null
  }

  const roleAccessLevelById = new Map<string, ProjectAccessLevel | null>(
    project.roles.map(role => [role.id, getAccessLevelFromOidcGroup(role.oidcGroup)]),
  )

  return project.members.reduce((acc, membership) => {
    const highest = membership.roleIds.reduce((highest: ProjectAccessLevel | null, roleId) => {
      const level = roleAccessLevelById.get(roleId)
      if (level !== null && level !== undefined && (highest === null || level > highest)) return level
      return highest
    }, null)
    acc.set(membership.user.id, highest ?? AccessLevel.GUEST)
    return acc
  }, new Map<string, ProjectAccessLevel>())
}

export function generateGitlabCIConfigContent() {
  return stringify({
    variables: {
      PROJECT_NAME: {
        description: 'Nom du dépôt (dans ce Gitlab) à synchroniser.',
      },
      GIT_BRANCH_DEPLOY: {
        description: 'Nom de la branche à synchroniser.',
        value: 'main',
      },
      SYNC_ALL: {
        description: 'Synchroniser toutes les branches.',
        value: 'false',
      },
    },
    include: [
      {
        project: '$CATALOG_PATH',
        file: 'mirror.yml',
        ref: 'main',
      },
    ],
    repo_pull_sync: {
      extends: '.repo_pull_sync',
      only: [
        'api',
        'triggers',
        'web',
        'schedules',
      ],
    },
  })
}

export function generateMirrorScriptContent() {
  return `#!/bin/bash

set -e

# Colorize terminal
red='\\e[0;31m'
no_color='\\033[0m'

# Console step increment
i=1

# Default values
BRANCH_TO_SYNC=main

print_help() {
  TEXT_HELPER="\\nThis script aims to send a synchronization request to DSO.\\nFollowing flags are available:
  -a  Api url to send the synchronization request
  -b  Branch which is wanted to be synchronize for the given repository (default '$BRANCH_TO_SYNC')
  -g  GitLab token to trigger the pipeline on the gitlab mirror project
  -i  Gitlab mirror project id
  -r  Gitlab repository name to mirror
  -h  Print script help\\n"
  printf "$TEXT_HELPER"
}

print_args() {
  printf "\\nArguments received:
  -a API_URL: $API_URL
  -b BRANCH_TO_SYNC: $BRANCH_TO_SYNC
  -g GITLAB_TRIGGER_TOKEN length: \${#GITLAB_TRIGGER_TOKEN}
  -i GITLAB_MIRROR_PROJECT_ID: $GITLAB_MIRROR_PROJECT_ID
  -r REPOSITORY_NAME: $REPOSITORY_NAME\\n"
}

# Parse options
while getopts :ha:b:g:i:r: flag
do
  case "\${flag}" in
    a)
      API_URL=\${OPTARG};;
    b)
      BRANCH_TO_SYNC=\${OPTARG};;
    g)
      GITLAB_TRIGGER_TOKEN=\${OPTARG};;
    i)
      GITLAB_MIRROR_PROJECT_ID=\${OPTARG};;
    r)
      REPOSITORY_NAME=\${OPTARG};;
    h)
      printf "\\nHelp requested.\\n"
      print_help
      printf "\\nExiting.\\n"
      exit 0;;
    *)
      printf "\\nInvalid argument \${OPTARG} (\${flag}).\\n"
      print_help
      print_args
      exit 1;;
  esac
done

# Test if arguments are missing
if [ -z \${API_URL} ] || [ -z \${BRANCH_TO_SYNC} ] || [ -z \${GITLAB_TRIGGER_TOKEN} ] || [ -z \${GITLAB_MIRROR_PROJECT_ID} ] || [ -z \${REPOSITORY_NAME} ]; then
  printf "\\nArgument(s) missing!\\n"
  print_help
  print_args
  exit 2
fi

# Print arguments
print_args

# Send synchronization request
printf "\\n\${red}\${i}.\${no_color} Send request to DSO api.\\n\\n"

curl \\
  -X POST \\
  --fail \\
  -F token=\${GITLAB_TRIGGER_TOKEN} \\
  -F ref=main \\
  -F variables[GIT_BRANCH_DEPLOY]=\${BRANCH_TO_SYNC} \\
  -F variables[PROJECT_NAME]=\${REPOSITORY_NAME} \\
  "\${API_URL}/api/v4/projects/\${GITLAB_MIRROR_PROJECT_ID}/trigger/pipeline"
`
}

const ownedUserRegex = /group_\d+_bot/u

export function isOwnedUser(member: MemberSchema) {
  return ownedUserRegex.test(member.username)
}

export function isOwnedRepo(repo: ProjectSchema) {
  return repo.topics?.includes(TOPIC_PLUGIN_MANAGED) ?? false
}

export function isSystemRepo(repo: ProjectSchema) {
  // Console-owned plumbing repos (infra-apps, mirror, observability values, ...) carry the
  // `system-managed` topic and are never listed in project.repositories; protect them from purge.
  // Topic-based instead of a hardcoded name list so any plugin can opt its system repo in.
  return repo.topics?.includes(TOPIC_SYSTEM_MANAGED) ?? false
}

export function isDeclaredRepo(project: ProjectWithDetails, repo: ProjectSchema) {
  // A repo declared in project.repositories is managed by the console and must never be purged,
  // even though it may not carry the `system-managed` topic yet (e.g. repos created before the
  // topic existed). The orphan purge only targets repos that are neither system- nor declared
  // in the project; keeping this check makes the purge safe for pre-existing repos until the
  // next reconciliation tags them.
  return project.repositories.some(r => r.internalRepoName === repo.name)
}

export interface UpsertProjectGroupRepoOptions {
  description?: string
  ciConfigPath?: string
  extraTopics?: string[]
}

const managedTopics = (extraTopics: string[]) => [TOPIC_PLUGIN_MANAGED, ...extraTopics]

function sameTopics(a: string[], b: string[]) {
  return a.slice().sort((x, y) => x.localeCompare(y)).join(',') === b.slice().sort((x, y) => x.localeCompare(y)).join(',')
}

function sameDescription(repo: ProjectSchema, description?: string) {
  return (repo.description ?? '') === (description ?? '')
}

// `Projects.show` resolves by path, so a drifted display name here is the one signal
// `triggerMirror` relies on to find the target/mirror repos; never skip the restore write.
const sameName = (repo: ProjectSchema, repoName: string) => repo.name === repoName

function sameCiConfigPath(repo: ProjectSchema, ciConfigPath?: string) {
  const repoCiConfigPath = typeof repo.ci_config_path === 'string' ? repo.ci_config_path : ''
  return repoCiConfigPath === (ciConfigPath ?? '')
}

export function isRepoSettingsChanged(
  repo: ProjectSchema,
  repoName: string,
  { description, ciConfigPath, extraTopics = [] }: UpsertProjectGroupRepoOptions,
): boolean {
  return !sameTopics(managedTopics(extraTopics), repo.topics ?? [])
    || !sameDescription(repo, description)
    || !sameName(repo, repoName)
    || !sameCiConfigPath(repo, ciConfigPath)
}

export function getProjectPluginConfig(project: ProjectWithDetails, key: string) {
  return project.plugins?.find(p => p.key === key)?.value
}
export function adminRoleFlag(user: Pick<ProjectWithDetails['members'][0]['user'], 'adminRoleIds'>, adminRoleIds: string[]): boolean | undefined {
  if (adminRoleIds.length === 0) return undefined
  return user.adminRoleIds?.some(id => adminRoleIds.includes(id))
}

export function isGitbeakerNotFound(error: unknown): error is GitbeakerRequestError {
  // gitbeaker's typed `cause.description` is a string, but some paths emit a non-string one — key 404 off status, not text.
  return error instanceof GitbeakerRequestError && error.cause?.response?.status === 404
}

export async function unlessNotFound<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch (error) {
    if (isGitbeakerNotFound(error)) return undefined
    throw error
  }
}

export function hasGitbeakerCause(error: unknown, pattern: string | RegExp): error is GitbeakerRequestError {
  if (!(error instanceof GitbeakerRequestError)) return false
  // gitbeaker types `cause.description` as a string but copies the raw GitLab `message` field,
  // which can be an object on validation errors (e.g. {"path": ["has already been taken"]}).
  const description = typeof error.cause?.description === 'string'
    ? error.cause.description
    : JSON.stringify(error.cause?.description ?? '')
  return typeof pattern === 'string' ? description.includes(pattern) : pattern.test(description)
}

export function isGitbeakerUnauthorized(error: unknown): error is GitbeakerRequestError {
  return error instanceof GitbeakerRequestError && error.cause?.response?.status === 401
}

// Whether a Gitbeaker error signals an entity already existing (race collision):
// "has already been taken" / "already exists" messages.
export function isGitbeakerRace(error: unknown): error is GitbeakerRequestError {
  return hasGitbeakerCause(error, 'has already been taken')
    || hasGitbeakerCause(error, /already exists/i)
}

// Whether a rejected commit request actually landed: GitLab reports name
// collisions and duplicate commits on the same endpoint signatures, plus a bare
// 400 (Bad Request) for a duplicate commit payload.
export function isCommitAlreadyApplied(error: unknown): error is GitbeakerRequestError {
  return isGitbeakerRace(error)
    || (error instanceof GitbeakerRequestError && error.cause?.response?.status === 400)
}

// Runs an idempotent write: tries `create`, and on a GitLab race collision
// reloads via `reload` and returns the existing entity instead of failing.
// `onCollision` is invoked once when a collision is detected. If the reload
// finds nothing, the original error is rethrown so genuine failures are not
// swallowed.
export async function ensure<T>({
  create,
  reload,
  onCollision,
}: {
  create: () => Promise<T>
  reload: () => Promise<T | undefined>
  onCollision?: (error: unknown) => void
}): Promise<T> {
  try {
    return await create()
  } catch (error) {
    if (isGitbeakerRace(error)) {
      onCollision?.(error)
      const existing = await reload()
      if (existing) return existing
    }
    throw error
  }
}
