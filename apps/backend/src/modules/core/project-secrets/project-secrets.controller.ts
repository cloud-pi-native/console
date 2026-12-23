import { Controller, Get, Inject, UseGuards } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { ProjectGuard } from '../../infrastructure/permission/project/project.guard'
import { ProjectSecretsService } from './project-secrets.service'

@Controller('api/v1/projects')
@ApiTags('project-secrets')
@UseGuards(ProjectGuard)
export class ProjectSecretsController {
  constructor(
    @Inject(ProjectSecretsService) private readonly projectSecrets: ProjectSecretsService,
  ) {}

  @Get('/:projectId/secrets')
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectPermission('SeeSecrets')
  @ApiOperation({ summary: 'Liste les secrets d un projet', operationId: 'Projects.getProjectSecrets' })
  @ApiParam({ name: 'projectId', required: true, description: 'Identifiant du projet' })
  @ApiOkResponse({ description: 'Secrets du projet par environnement' })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async get(
    @Project() project: { id: string },
  ): Promise<Record<string, Record<string, string>>> {
    return this.projectSecrets.get(project.id)
  }
}
