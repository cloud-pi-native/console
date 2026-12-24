import type { ServiceChain, ServiceChainDetails, ServiceChainFlows } from '@cpn-console/shared'
import { ErrorSchema, ServiceChainDetailsSchema, ServiceChainFlowsSchema, ServiceChainSchema } from '@cpn-console/shared'
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common'
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTooManyRequestsResponse } from '@nestjs/swagger'
import { ApiExternalServiceProblem } from '../../infrastructure/errors/problem.decorator'
import { createProblem } from '../../infrastructure/errors/problem.utils'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { ServiceChainService } from './service-chain.service'

@Controller('api/v1/service-chains')
export class ServiceChainController {
  constructor(
    @Inject(ServiceChainService)
    private readonly serviceChainService: ServiceChainService,
  ) {}

  @Post('validate/:validationId')
  @ApiOperation({
    summary: 'Validate Service Chain creation',
    description: 'Trigger the whole service chain creation.',
  })
  @ApiParam({ name: 'validationId', type: String, format: 'uuid', description: 'ID used to validate the request of the service chain.' })
  @ApiNoContentResponse()
  @ApiTooManyRequestsResponse({
    description: 'Too Many Requests: the validation is already done.',
    standardSchema: ErrorSchema,
    example: createProblem(HttpStatus.TOO_MANY_REQUESTS, 'Cette opération a déjà été effectuée'),
  })
  @ApiExternalServiceProblem('Un service externe a échoué')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireUser()
  @RequireAdminPermission('ManageSystem')
  async validate(@Param('validationId', ParseUUIDPipe) validationId: string): Promise<void> {
    await this.serviceChainService.validate(validationId)
  }

  @Get()
  @ApiOperation({
    summary: 'Get Service Chains',
    description: 'Retrieve Service Chains authorized for user',
  })
  @ApiOkResponse({ standardSchema: ServiceChainSchema.array() })
  @ApiExternalServiceProblem('Un service externe a échoué')
  @RequireUser()
  @RequireAdminPermission('ListSystem')
  async list(): Promise<ServiceChain[]> {
    return this.serviceChainService.list()
  }

  @Get(':serviceChainId')
  @ApiOperation({
    summary: 'Get Service Chain details',
    description: 'Retrieved details of a Service Chain.',
  })
  @ApiParam({ name: 'serviceChainId', type: String, format: 'uuid', description: 'ID of the service chain.' })
  @ApiOkResponse({ standardSchema: ServiceChainDetailsSchema })
  @ApiExternalServiceProblem('Un service externe a échoué')
  @RequireUser()
  @RequireAdminPermission('ListSystem')
  async getDetails(@Param('serviceChainId', ParseUUIDPipe) id: string): Promise<ServiceChainDetails> {
    return this.serviceChainService.getDetails(id)
  }

  @Post(':serviceChainId/retry')
  @ApiOperation({
    summary: 'Retry Service Chain creation',
    description: 'Retry the whole service chain creation from the point it failed.',
  })
  @ApiParam({ name: 'serviceChainId', type: String, format: 'uuid', description: 'ID of the service chain.' })
  @ApiNoContentResponse()
  @ApiTooManyRequestsResponse({
    description: 'Too Many Requests: the service chain already succeeded, no retry is needed.',
    standardSchema: ErrorSchema,
    example: createProblem(HttpStatus.TOO_MANY_REQUESTS, 'Cette opération a déjà été effectuée'),
  })
  @ApiExternalServiceProblem('Un service externe a échoué')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireUser()
  @RequireAdminPermission('ManageSystem')
  async retry(@Param('serviceChainId', ParseUUIDPipe) id: string): Promise<void> {
    await this.serviceChainService.retry(id)
  }

  @Get(':serviceChainId/flows')
  @ApiOperation({
    summary: 'Get Service Chain flow details',
    description: 'Retrieved flow details of a Service Chain.',
  })
  @ApiParam({ name: 'serviceChainId', type: String, format: 'uuid', description: 'ID of the service chain.' })
  @ApiOkResponse({ standardSchema: ServiceChainFlowsSchema })
  @ApiExternalServiceProblem('Un service externe a échoué')
  @RequireUser()
  @RequireAdminPermission('ListSystem')
  async getFlows(@Param('serviceChainId', ParseUUIDPipe) id: string): Promise<ServiceChainFlows> {
    return this.serviceChainService.getFlows(id)
  }
}
