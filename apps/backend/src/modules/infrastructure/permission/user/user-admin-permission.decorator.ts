import type { AdminAuthorized } from '@cpn-console/shared'
import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'

export const ADMIN_PERMISSIONS_KEY = 'admin-permissions'

export function RequireAdminPermission(...permissions: (keyof typeof AdminAuthorized)[]) {
  return applyDecorators(SetMetadata(ADMIN_PERMISSIONS_KEY, permissions), ApiExtension(`x-${ADMIN_PERMISSIONS_KEY}`, permissions))
}
