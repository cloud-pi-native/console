import type { ConfigType } from '@nestjs/config'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { baseConfigFactory } from '../../../config/base.config'
import { apiRef } from '../../../swagger/schemas'

@Controller('api/v1/version')
@ApiTags('version')
export class VersionController {
  constructor(
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Retourne la version de l application', operationId: 'System.getVersion', security: [] })
  @ApiOkResponse({ description: 'Version de l application' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  getVersion() {
    return { version: this.baseConfig.appVersion }
  }
}
