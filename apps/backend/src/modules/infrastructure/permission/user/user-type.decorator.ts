import type { User } from '@prisma/client'
import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'

export const USER_TYPES_KEY = 'user-types'

export function RequireUserType(...types: User['type'][]) {
  return applyDecorators(SetMetadata(USER_TYPES_KEY, types), ApiExtension(`x-${USER_TYPES_KEY}`, types))
}
