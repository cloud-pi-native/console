import type { HealthCheckResult } from '@nestjs/terminus'
import { HealthSchema } from '@cpn-console/shared'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger'
import { HealthCheck } from '@nestjs/terminus'
import { HealthzService } from './healthz.service'

@Controller('api/v1/healthz')
export class HealthzController {
  constructor(@Inject(HealthzService) private readonly healthz: HealthzService) {}

  @Get()
  @ApiOperation({
    summary: 'Get health',
    description: 'Retrieve api health infos.',
  })
  @ApiOkResponse({ standardSchema: HealthSchema })
  @HealthCheck()
  check(): Promise<HealthCheckResult> {
    return this.healthz.check()
  }
}
