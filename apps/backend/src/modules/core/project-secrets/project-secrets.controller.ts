import type { ProjectSecrets } from '@cpn-console/shared'
import { ProjectSecretsSchema } from '@cpn-console/shared'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { ProjectSecretsService } from './project-secrets.service'

@ApiParam({ name: 'projectId', type: String, description: 'ID or slug of the project.' })
@Controller('api/v1/projects')
@RequireProject()
export class ProjectSecretsController {
  constructor(
    @Inject(ProjectSecretsService) private readonly projectSecrets: ProjectSecretsService,
  ) {}

  @Get('/:projectId/secrets')
  @ApiOperation({
    summary: 'Get project secrets',
    description: 'Retrieved a project secrets.',
  })
  @ApiOkResponse({ standardSchema: ProjectSecretsSchema })
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectPermission('SeeSecrets')
  async get(
    @Project() project: { id: string },
  ): Promise<ProjectSecrets> {
    return this.projectSecrets.get(project.id)
  }
}
