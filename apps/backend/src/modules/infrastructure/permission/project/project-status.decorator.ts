import type { Project } from '@prisma/client'
import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'

export const PROJECT_STATUS_KEY = 'project-status'

export function RequireProjectStatus(...statuses: Project['status'][]) {
  return applyDecorators(SetMetadata(PROJECT_STATUS_KEY, statuses), ApiExtension(`x-${PROJECT_STATUS_KEY}`, statuses))
}
