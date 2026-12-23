import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { projectContract } from '@cpn-console/shared'
import { Body, Controller, HttpCode, HttpStatus, Inject, Logger, Post, Req, UseGuards } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { ProjectBulkService } from './project-bulk.service'

@Controller('api/v1/projects-bulk')
@ApiTags('projects')
export class ProjectBulkController {
  private readonly logger = new Logger(ProjectBulkController.name)

  constructor(
    @Inject(ProjectBulkService) private readonly projectBulk: ProjectBulkService,
  ) {}

  @Post('')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(UserGuard)
  @RequireAdminPermission('Manage')
  @ApiOperation({ summary: 'Applique une action en masse sur les projets', operationId: 'Projects.bulkActionProject' })
  @ApiAcceptedResponse({ description: 'Action en masse acceptée' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async bulkAction(
    @Body(new ZodValidationPipe(projectContract.bulkActionProject.body)) body: typeof projectContract.bulkActionProject.body._type,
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
