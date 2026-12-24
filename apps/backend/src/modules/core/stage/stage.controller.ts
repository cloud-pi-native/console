import type { CreateStageBody, Stage, StageAssociatedEnvironments, UpdateStageBody } from '@cpn-console/shared'
import { CreateStageBodySchema, StageAssociatedEnvironmentsSchema, StageSchema, UpdateStageBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { StageService } from './stage.service'
import { toStage, toStageAssociatedEnvironments, toStages } from './stage.utils'

@Controller('api/v1/stages')
export class StageController {
  constructor(@Inject(StageService) private readonly service: StageService) {}

  @Get()
  @ApiOperation({
    summary: 'Get stages',
    description: 'Retrieved all stages.',
  })
  @ApiOkResponse({ standardSchema: StageSchema.array() })
  async list(): Promise<Stage[]> {
    return toStages(await this.service.listStages())
  }

  @Get(':stageId/environments')
  @ApiOperation({
    summary: 'Get stages',
    description: 'Retrieved all stages.',
  })
  @ApiParam({ name: 'stageId', type: String, format: 'uuid', description: 'ID of the stage.' })
  @ApiOkResponse({ standardSchema: StageAssociatedEnvironmentsSchema })
  @RequireUser()
  @RequireAdminPermission('ListStages')
  async getStageEnvironments(
    @Param('stageId', ParseUUIDPipe) stageId: string,
  ): Promise<StageAssociatedEnvironments> {
    return toStageAssociatedEnvironments(await this.service.getStageAssociatedEnvironments(stageId))
  }

  @Post()
  @ApiOperation({
    summary: 'Create stage',
    description: 'Create new stage.',
  })
  @ApiCreatedResponse({ standardSchema: StageSchema })
  @HttpCode(HttpStatus.CREATED)
  @RequireUser()
  @RequireAdminPermission('ManageStages')
  async create(
    @Body({ schema: CreateStageBodySchema }) body: CreateStageBody,
  ): Promise<Stage> {
    return toStage(await this.service.createStage(body))
  }

  @Put(':stageId')
  @ApiOperation({
    summary: 'Update stage',
    description: 'Update a stage by its ID.',
  })
  @ApiParam({ name: 'stageId', type: String, format: 'uuid', description: 'ID of the stage.' })
  @ApiOkResponse({ standardSchema: StageSchema })
  @RequireUser()
  @RequireAdminPermission('ManageStages')
  async update(
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body({ schema: UpdateStageBodySchema }) body: UpdateStageBody,
  ): Promise<Stage> {
    return toStage(await this.service.updateStage(stageId, body))
  }

  @Delete(':stageId')
  @ApiOperation({
    summary: 'Delete stage',
    description: 'Delete a stage by its ID.',
  })
  @ApiParam({ name: 'stageId', type: String, format: 'uuid', description: 'ID of the stage.' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireUser()
  @RequireAdminPermission('ManageStages')
  async delete(
    @Param('stageId', ParseUUIDPipe) stageId: string,
  ): Promise<void> {
    await this.service.deleteStage(stageId)
  }
}
