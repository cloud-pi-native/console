import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'

export const PROJECT_LOCKED_KEY = 'project-locked'

export function RequireProjectLocked(locked: boolean) {
  // Swagger UI displays a false boolean as null
  return applyDecorators(SetMetadata(PROJECT_LOCKED_KEY, locked), ApiExtension(`x-${PROJECT_LOCKED_KEY}`, String(locked)))
}
