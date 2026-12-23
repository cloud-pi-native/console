import type { BulkActionProjectBody } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { BulkActionProjectBodySchema } from '@cpn-console/shared'
import { Body, Controller, HttpCode, HttpStatus, Inject, Logger, Post, Req } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOperation } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { ProjectBulkService } from './project-bulk.service'

@Controller('api/v1/projects-bulk')
export class ProjectBulkController {
  private readonly logger = new Logger(ProjectBulkController.name)

  constructor(
    @Inject(ProjectBulkService) private readonly projectBulk: ProjectBulkService,
  ) {}

  @Post('')
  @ApiOperation({
    summary: 'Perform bulk action on projects',
    description: 'Perform bulk action on projects.',
  })
  @ApiAcceptedResponse()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireUser()
  @RequireAdminPermission('Manage')
  async bulkAction(
    @Body({ schema: BulkActionProjectBodySchema }) body: BulkActionProjectBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    const target = body.projectIds === 'all'
      ? 'all'
      : `count=${body.projectIds.length}`

    this.logger.log(`project.bulkAction requested (action=${body.action}, target=${target})`)
    await this.projectBulk.bulkAction(body, user.userId, request.id)
    this.logger.log(`project.bulkAction accepted (action=${body.action})`)
  }
}
