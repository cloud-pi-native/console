import type { Version } from '@cpn-console/shared'
import type { ConfigType } from '@nestjs/config'
import { VersionSchema } from '@cpn-console/shared'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger'
import { baseConfigFactory } from '../../../config/base.config'

@Controller('api/v1/version')
export class VersionController {
  constructor(
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get version',
    description: 'Retrieve api version.',
  })
  @ApiOkResponse({ standardSchema: VersionSchema })
  getVersion(): Version {
    return { version: this.baseConfig.appVersion }
  }
}
