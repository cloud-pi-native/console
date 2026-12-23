import type { PluginSchema, UpdatePluginsConfigBody } from '@cpn-console/shared'
import { pluginSchema, UpdatePluginsConfigBodySchema } from '@cpn-console/shared'
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common'
import { ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { SystemConfigService } from './system-config.service'

@Controller('api/v1/system/plugins')
export class SystemConfigController {
  constructor(@Inject(SystemConfigService) private readonly service: SystemConfigService) {}

  @Get()
  @ApiOperation({
    summary: 'Get plugins configuration',
    description: 'Get plugins configuration',
  })
  @ApiOkResponse({ standardSchema: pluginSchema.array() })
  @RequireUser()
  @RequireAdminPermission('ListSystem')
  async get(): Promise<PluginSchema[]> {
    return this.service.list()
  }

  @Post()
  @ApiOperation({
    summary: 'Update project service configuration',
    description: 'Update project service configuration',
  })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireUser()
  @RequireAdminPermission('ManageSystem')
  async update(@Body({ schema: UpdatePluginsConfigBodySchema }) body: UpdatePluginsConfigBody): Promise<void> {
    await this.service.update(body)
  }
}
