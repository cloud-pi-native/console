import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { HealthCheck } from '@nestjs/terminus'
import { apiRef } from '../../../swagger/schemas'
import { HealthzService } from './healthz.service'

@Controller('api/v1/healthz')
@ApiTags('health')
export class HealthzController {
  constructor(@Inject(HealthzService) private readonly healthz: HealthzService) {}

  @Get()
  @HealthCheck()
  @ApiOperation({ summary: 'Vérifie la santé du service', operationId: 'System.getHealth', security: [] })
  @ApiOkResponse({ description: 'État de santé du service' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  check() {
    return this.healthz.check()
  }
}
