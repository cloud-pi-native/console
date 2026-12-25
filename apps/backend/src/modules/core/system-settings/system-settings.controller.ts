import type { SystemSetting } from '@cpn-console/shared'
import { SystemSettingSchema } from '@cpn-console/shared'
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Query, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { SystemSettingsService } from './system-settings.service'

@Controller('api/v1/system/settings')
@ApiTags('system-settings')
export class SystemSettingsController {
  constructor(@Inject(SystemSettingsService) private readonly service: SystemSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Liste les paramètres système', operationId: 'SystemSettings.listSystemSettings', security: [] })
  @ApiQuery({ name: 'key', required: false, description: 'Filtre par clé de paramètre' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('SystemSettingSchema') } })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async list(
    @Query('key') key?: string,
  ) {
    return this.service.list(key)
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageSystem')
  @ApiOperation({ summary: 'Crée ou met à jour un paramètre système', operationId: 'SystemSettings.upsertSystemSetting' })
  @ApiCreatedResponse({ schema: apiRef('SystemSettingSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async upsert(
    @Body(new ZodValidationPipe(SystemSettingSchema)) data: SystemSetting,
  ) {
    return this.service.upsert(data)
  }
}
