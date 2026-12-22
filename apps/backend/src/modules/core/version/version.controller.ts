import type { ConfigType } from '@nestjs/config'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { baseConfigFactory } from '../../../config/base.config'

@Controller('api/v1/version')
@ApiTags('version')
export class VersionController {
  constructor(
    @Inject(baseConfigFactory.KEY) private readonly baseConfig: ConfigType<typeof baseConfigFactory>,
  ) {}

  @Get()
  getVersion() {
    return { version: this.baseConfig.appVersion }
  }
}
