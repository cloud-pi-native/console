import type { CreateStageBody, Stage, StageAssociatedEnvironments, UpdateStageBody } from '@cpn-console/shared'
import { CreateStageBodySchema, UpdateStageBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { StageService } from './stage.service'
import { toStage, toStageAssociatedEnvironments, toStages } from './stage.utils'

@Controller('api/v1/stages')
@ApiTags('stages')
export class StageController {
  constructor(@Inject(StageService) private readonly service: StageService) {}

  @Get()
  @ApiOperation({ summary: 'Liste les stages', operationId: 'Stages.listStages', security: [] })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('StageSchema') } })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async list(): Promise<Stage[]> {
    return toStages(await this.service.listStages())
  }

  @Get(':stageId/environments')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ListStages')
  @ApiOperation({ summary: 'Liste les environnements d un stage', operationId: 'Stages.getStageEnvironments' })
  @ApiParam({ name: 'stageId', required: true, description: 'Identifiant du stage' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('EnvironmentSchema') } })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getStageEnvironments(
    @Param('stageId', ParseUUIDPipe) stageId: string,
  ): Promise<StageAssociatedEnvironments> {
    return toStageAssociatedEnvironments(await this.service.getStageAssociatedEnvironments(stageId))
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageStages')
  @ApiOperation({ summary: 'Crée un stage', operationId: 'Stages.createStage' })
  @ApiCreatedResponse({ schema: apiRef('StageSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(CreateStageBodySchema)) data: CreateStageBody,
  ): Promise<Stage> {
    return toStage(await this.service.createStage(data))
  }

  @Put(':stageId')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageStages')
  @ApiOperation({ summary: 'Met à jour un stage', operationId: 'Stages.updateStage' })
  @ApiParam({ name: 'stageId', required: true, description: 'Identifiant du stage' })
  @ApiOkResponse({ schema: apiRef('StageSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async update(
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body(new ZodValidationPipe(UpdateStageBodySchema)) data: UpdateStageBody,
  ): Promise<Stage> {
    return toStage(await this.service.updateStage(stageId, data))
  }

  @Delete(':stageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageStages')
  @ApiOperation({ summary: 'Supprime un stage', operationId: 'Stages.deleteStage' })
  @ApiParam({ name: 'stageId', required: true, description: 'Identifiant du stage' })
  @ApiNoContentResponse({ description: 'Stage supprimé' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async delete(
    @Param('stageId', ParseUUIDPipe) stageId: string,
  ): Promise<void> {
    await this.service.deleteStage(stageId)
  }
}
