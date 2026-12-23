import type { ServiceHealth } from './service-monitor.service'
import { ServiceHealthDetailsSchema, ServiceHealthSchema } from '@cpn-console/shared'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { ServiceMonitorService } from './service-monitor.service'
import { toPublicServiceHealth, toServiceHealth } from './service-monitor.utils'

@Controller('api/v1')
export class ServiceMonitorController {
  constructor(
    @Inject(ServiceMonitorService) private readonly service: ServiceMonitorService,
  ) {}

  @Get('health-services')
  @ApiOperation({
    summary: 'Get services health',
    description: 'Retrieve services health.',
  })
  @ApiOkResponse({ standardSchema: ServiceHealthSchema.array() })
  getServiceHealth(): Promise<ServiceHealth[]> {
    return this.service.getServiceHealth().then(health => health.map(toPublicServiceHealth))
  }

  @Get('complete-services')
  @ApiOperation({
    summary: 'Get services health with cause',
    description: 'Retrieve services health with cause.',
  })
  @ApiOkResponse({ standardSchema: ServiceHealthDetailsSchema.array() })
  @RequireUser()
  @RequireAdminPermission('ListSystem')
  getCompleteServiceHealth(): Promise<ServiceHealth[]> {
    return this.service.getServiceHealth().then(health => health.map(toServiceHealth))
  }

  @Get('refresh-services')
  @ApiOperation({
    summary: 'Force services health',
    description: 'Retrieved services health.',
  })
  @ApiOkResponse({ standardSchema: ServiceHealthSchema.array() })
  @RequireUser()
  @RequireAdminPermission('ManageSystem')
  refreshServiceHealth(): Promise<ServiceHealth[]> {
    return this.service.refreshServiceHealth().then(health => health.map(toServiceHealth))
  }
}
