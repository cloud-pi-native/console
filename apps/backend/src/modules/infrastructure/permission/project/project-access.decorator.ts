import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'

export const PROJECT_ACCESS_KEY = 'project-access'

export function RequireProjectAccess() {
  return applyDecorators(SetMetadata(PROJECT_ACCESS_KEY, true), ApiExtension(`x-${PROJECT_ACCESS_KEY}`, true))
}
