import { Controller, Get, Inject, UseGuards } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ServiceMonitorService } from './service-monitor.service'
import { toPublicServiceHealth, toServiceHealth } from './service-monitor.utils'

@Controller('api/v1')
@ApiTags('service-monitor')
export class ServiceMonitorController {
  constructor(
    @Inject(ServiceMonitorService) private readonly service: ServiceMonitorService,
  ) {}

  @Get('health-services')
  @ApiOperation({ summary: 'Liste l état de santé public des services', operationId: 'Services.getServiceHealth', security: [] })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ServiceHealthSchema') } })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  getServiceHealth() {
    return this.service.getServiceHealth().then(health => health.map(toPublicServiceHealth))
  }

  @Get('complete-services')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ListSystem')
  @ApiOperation({ summary: 'Liste l état de santé complet des services', operationId: 'Services.getCompleteServiceHealth' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ServiceHealthSchema') } })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  getCompleteServiceHealth() {
    return this.service.getServiceHealth().then(health => health.map(toServiceHealth))
  }

  @Get('refresh-services')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageSystem')
  @ApiOperation({ summary: 'Rafraîchit l état de santé des services', operationId: 'Services.refreshServiceHealth' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ServiceHealthSchema') } })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  refreshServiceHealth() {
    return this.service.refreshServiceHealth().then(health => health.map(toServiceHealth))
  }
}
