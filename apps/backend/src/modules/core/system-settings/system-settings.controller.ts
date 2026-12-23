import type { ListSystemSettingsQuery, SystemSetting, UpsertSystemSettingBody } from '@cpn-console/shared'
import { ListSystemSettingsQuerySchema, SystemSettingSchema, UpsertSystemSettingBodySchema } from '@cpn-console/shared'
import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { SystemSettingsService } from './system-settings.service'

@Controller('api/v1/system/settings')
export class SystemSettingsController {
  constructor(@Inject(SystemSettingsService) private readonly service: SystemSettingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Get System Settings state',
    description: 'Get System Settings state',
  })
  @ApiOkResponse({ standardSchema: SystemSettingSchema.array() })
  async list(
    @Query({ schema: ListSystemSettingsQuerySchema }) { key }: ListSystemSettingsQuery,
  ): Promise<SystemSetting[]> {
    return this.service.list(key)
  }

  @Post()
  @ApiOperation({
    summary: 'Update System Settings state',
    description: 'Update System Settings state',
  })
  @ApiCreatedResponse({ standardSchema: SystemSettingSchema })
  @RequireUser()
  @RequireAdminPermission('ManageSystem')
  async upsert(
    @Body({ schema: UpsertSystemSettingBodySchema }) body: UpsertSystemSettingBody,
  ): Promise<SystemSetting> {
    return this.service.upsert(body)
  }
}
