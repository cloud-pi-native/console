import type { ProjectAuthorized } from '@cpn-console/shared'
import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'

export const PROJECT_PERMISSION_KEY = 'project-permission'

export function RequireProjectPermission(...permissions: (keyof typeof ProjectAuthorized)[]) {
  return applyDecorators(SetMetadata(PROJECT_PERMISSION_KEY, permissions), ApiExtension(`x-${PROJECT_PERMISSION_KEY}`, permissions))
}
