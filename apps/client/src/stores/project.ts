import type {
  CreateProjectBody,
  ListProjectsQuery,
  ProjectV2,
} from '@cpn-console/shared'
import pDebounce from 'p-debounce'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { apiClient, extractData } from '@/api/xhr-client.js'
import { getKeycloak } from '@/utils/keycloak/keycloak.js'
import { Project } from '@/utils/project-utils.js'
import { useUserStore } from './user.js'

export const useProjectStore = defineStore('project', () => {
  const userStore = useUserStore()

  const amIPartOf = (project: ProjectV2) =>
    project.status !== 'archived'
    && (project.ownerId === userStore.userProfile?.id
      || project.members.some(
        member => member.userId === userStore.userProfile?.id,
      ))

  // mostly for admin views
  const projectsBySlug = ref<Record<string, Project>>({})

  const projects = computed(() =>
    Object.values(projectsBySlug.value).sort((p1, p2) =>
      p1.slug.localeCompare(p2.slug),
    ),
  )

  const myProjects = computed(() =>
    Object.values(projectsBySlug.value).filter(
      project => project.status !== 'archived' && amIPartOf(project),
    ),
  )

  // Project roles whose OIDC group is missing from the current token groups: same
  // staleness contract as admin roles (#2852) — the token only re-issues its claims
  // at login/refresh, so the role takes effect only after a session refresh.
  const myProjectRolesOidcStale = computed(() => {
    const groups = getKeycloak().idTokenParsed?.groups ?? []
    const userId = userStore.userProfile?.id
    if (!userId) return false
    return myProjects.value.some((project) => {
      const member = project.members.find(m => m.userId === userId)
      if (!member) return false
      return project.roles.some(role =>
        role.oidcGroup
        && member.roleIds.includes(role.id)
        && !groups.includes(role.oidcGroup))
    })
  })

  const updateStore = async (projectsRecieved: ProjectV2[]) => {
    return projectsRecieved.map((project) => {
      if (project.slug in projectsBySlug.value) {
        return projectsBySlug.value[project.slug].Commands.updateData(project)
      }
      const newProject = new Project(project)
      projectsBySlug.value[project.slug] = newProject
      return newProject
    })
  }

  const selectFromStore = (slugs: ProjectV2['slug'][]) => {
    return slugs
      .filter(slug => slug in projectsBySlug.value)
      .map(slug => projectsBySlug.value[slug])
  }

  const getProject = async (projectId: ProjectV2['id']) => {
    const res = await apiClient.Projects.getProject({
      params: { projectId },
    }).then((response: any) => extractData(response, 200))
    return (await updateStore([res]))[0]
  }

  const listProjects = async (
    query: ListProjectsQuery = {
      filter: 'member',
      statusNotIn: 'archived',
    },
  ) => {
    const res = await apiClient.Projects.listProjects({ query }).then(
      (response: any) => extractData(response, 200),
    )
    await updateStore(res)
    return selectFromStore(res.map((project: any) => project.slug))
  }

  const listMyProjects = pDebounce(async () => {
    const res = await apiClient.Projects.listProjects({
      query: { filter: 'member', statusNotIn: 'archived' },
    }).then((response: any) => extractData(response, 200))
    for (const storedProject of myProjects.value) {
      if (
        !res.some((responseProject: any) => responseProject.id === storedProject.id)
      ) {
        delete projectsBySlug.value[storedProject.slug]
      }
    }
    await updateStore(res)
    return selectFromStore(res.map((project: any) => project.slug))
  }, 200)

  const createProject = async (body: CreateProjectBody) => {
    const project = await apiClient.Projects.createProject({ body }).then(
      (response: any) => extractData(response, 201),
    )
    projectsBySlug.value[project.slug] = new Project(project)
    return project
  }

  const generateProjectsData = () =>
    apiClient.Projects.getProjectsData().then((response: any) =>
      extractData(response, 200),
    )

  // Should only be used for components and vue outside of Project route and its children, consider using the props instead
  // Should only be update by beforeEnter() of Project route
  const lastSelectedProjectSlug = ref<ProjectV2['slug']>()

  return {
    projects,
    projectsBySlug,
    myProjects,
    myProjectRolesOidcStale,
    lastSelectedProjectSlug,
    getProject,
    listProjects,
    listMyProjects,
    createProject,
    generateProjectsData,
    updateStore,
  }
})
