import type { Prisma } from '@prisma/client'

export const projectRoleWithProjectSelect = {
  id: true,
  name: true,
  permissions: true,
  position: true,
  oidcGroup: true,
  type: true,
  projectId: true,
  project: {
    select: {
      slug: true,
      members: {
        distinct: 'userId',
      },
    },
  },
} satisfies Prisma.ProjectRoleSelect

export const projectRoleForDeleteSelect = {
  type: true,
} satisfies Prisma.ProjectRoleSelect

export const projectForRoleContextSelect = {
  id: true,
  slug: true,
  status: true,
  locked: true,
} satisfies Prisma.ProjectSelect

export type ProjectRoleWithProject = Prisma.ProjectRoleGetPayload<{ select: typeof projectRoleWithProjectSelect }>

export type ProjectForRoleContext = Prisma.ProjectRoleGetPayload<{ select: typeof projectForRoleContextSelect }>

export function getProjectBySlug(tx: Prisma.TransactionClient, projectId: string) {
  return tx.project.findUnique({ where: { id: projectId }, select: { slug: true } })
}

export function getProjectRoleForDelete(tx: Prisma.TransactionClient, projectId: string, roleId: string) {
  return tx.projectRole.findUnique({ where: { id: roleId, projectId }, select: projectRoleForDeleteSelect })
}

export function getProjectForUpsert(tx: Prisma.TransactionClient, projectId: string) {
  return tx.project.findUnique({ where: { id: projectId }, select: projectForRoleContextSelect })
}
