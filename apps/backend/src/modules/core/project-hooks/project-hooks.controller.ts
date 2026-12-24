import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { Controller, HttpCode, HttpStatus, Inject, Put, Req } from '@nestjs/common'
import { ApiNoContentResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { ProjectHooksService } from './project-hooks.service'

@ApiParam({ name: 'projectId', type: String, description: 'ID or slug of the project.' })
@Controller('api/v1/projects')
@RequireProject()
export class ProjectHooksController {
  constructor(
    @Inject(ProjectHooksService) private readonly projectHooks: ProjectHooksService,
  ) {}

  @Put('/:projectId/hooks')
  @ApiOperation({
    summary: 'Replay hooks for project',
    description: 'Replay hooks for a project.',
  })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ReplayHooks')
  async replay(
    @Project() project: ProjectContext,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.projectHooks.replay(project.id, user.userId, request.id)
  }
}
