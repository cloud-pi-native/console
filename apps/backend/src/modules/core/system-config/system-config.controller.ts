import type { PluginsUpdateBody } from '@cpn-console/shared'
import { pluginUpdateBody } from '@cpn-console/shared'
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common'
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { SystemConfigService } from './system-config.service'

@Controller('api/v1/system/plugins')
@ApiTags('system-config')
export class SystemConfigController {
  constructor(@Inject(SystemConfigService) private readonly service: SystemConfigService) {}

  @Get()
  @UseGuards(UserGuard)
  @RequireAdminPermission('ListSystem')
  @ApiOperation({ summary: 'Liste la configuration des plugins', operationId: 'SystemPlugin.getPluginsConfig' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('pluginSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async get() {
    return this.service.list()
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageSystem')
  @ApiOperation({ summary: 'Met à jour la configuration des plugins', operationId: 'SystemPlugin.updatePluginsConfig' })
  @ApiNoContentResponse({ description: 'Configuration des plugins mise à jour' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async update(@Body(new ZodValidationPipe(pluginUpdateBody)) body: PluginsUpdateBody) {
    await this.service.update(body)
  }
}
