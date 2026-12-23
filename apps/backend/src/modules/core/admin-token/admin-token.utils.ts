import type { AdminToken, ExposedAdminToken } from '@cpn-console/shared'
import type { AdminTokenRecord } from './admin-token-queries.utils'

export function toAdminToken(token: AdminTokenRecord): AdminToken {
  return {
    ...token,
    permissions: token.permissions.toString(),
    lastUse: token.lastUse?.toISOString() ?? null,
    expirationDate: token.expirationDate?.toISOString() ?? null,
    createdAt: token.createdAt.toISOString(),
  }
}

export function toExposedAdminToken(record: AdminTokenRecord, password: string): ExposedAdminToken {
  return { ...toAdminToken(record), password }
}
