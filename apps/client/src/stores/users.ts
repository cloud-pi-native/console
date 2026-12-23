import type { GetMatchingUsersQuery, PatchUsersBody, userContract } from '@cpn-console/shared'
import { defineStore } from 'pinia'
import { apiClient, extractData } from '@/api/xhr-client.js'

export const useUsersStore = defineStore('users', () => {
  const listUsers = async (query: typeof userContract.getAllUsers.query._input) =>
    apiClient.Users.getAllUsers({ query })
      .then((res: any) => extractData(res, 200))

  const listMatchingUsers = (query: GetMatchingUsersQuery) =>
    apiClient.Users.getMatchingUsers({ query })
      .then((res: any) => extractData(res, 200))

  const patchUsers = (body: PatchUsersBody) =>
    apiClient.Users.patchUsers({ body })
      .then((res: any) => extractData(res, 200))

  return {
    listUsers,
    listMatchingUsers,
    patchUsers,
  }
})
