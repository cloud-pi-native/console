import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { Controller, HttpCode, HttpStatus, Inject, Post, Req, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { ProjectHooksService } from './project-hooks.service'

@Controller('api/v1/projects')
@ApiTags('project-hooks')
@UseGuards(ProjectGuard)
export class ProjectHooksController {
  constructor(
    @Inject(ProjectHooksService) private readonly projectHooks: ProjectHooksService,
  ) {}

  @Post('/:projectId/hooks/replay')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ReplayHooks')
  @ApiOperation({ summary: 'Rejoue les hooks d un projet', operationId: 'Projects.replayHooksForProject' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiNoContentResponse({ description: 'Hooks rejoués' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async replay(
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.projectHooks.replay(project.id, user.userId, request.id)
  }
}
