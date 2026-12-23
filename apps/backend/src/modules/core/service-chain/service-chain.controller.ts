import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common'
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ServiceChainService } from './service-chain.service'

@Controller('api/v1/service-chains')
@ApiTags('service-chains')
export class ServiceChainController {
  constructor(
    @Inject(ServiceChainService)
    private readonly serviceChainService: ServiceChainService,
  ) {}

  @Post('validate/:validationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageSystem')
  @ApiOperation({ summary: 'Valide une chaîne de services', operationId: 'ServiceChains.validateServiceChain' })
  @ApiParam({ name: 'validationId', required: true, description: 'Identifiant de validation' })
  @ApiNoContentResponse({ description: 'Chaîne de services validée' })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 429, description: 'Trop de requêtes' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async validate(@Param('validationId', ParseUUIDPipe) validationId: string) {
    await this.serviceChainService.validate(validationId)
  }

  @Get()
  @UseGuards(UserGuard)
  @RequireAdminPermission('ListSystem')
  @ApiOperation({ summary: 'Liste les chaînes de services', operationId: 'ServiceChains.listServiceChains' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ServiceChainSchema') } })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async list() {
    return this.serviceChainService.list()
  }

  @Get(':serviceChainId')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ListSystem')
  @ApiOperation({ summary: 'Détaille une chaîne de services', operationId: 'ServiceChains.getServiceChainDetails' })
  @ApiParam({ name: 'serviceChainId', required: true, description: 'Identifiant de la chaîne de services' })
  @ApiOkResponse({ schema: apiRef('ServiceChainDetailsSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getDetails(@Param('serviceChainId', ParseUUIDPipe) id: string) {
    return this.serviceChainService.getDetails(id)
  }

  @Post(':serviceChainId/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireAdminPermission('ManageSystem')
  @ApiOperation({ summary: 'Relance une chaîne de services', operationId: 'ServiceChains.retryServiceChain' })
  @ApiParam({ name: 'serviceChainId', required: true, description: 'Identifiant de la chaîne de services' })
  @ApiNoContentResponse({ description: 'Relance déclenchée' })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 429, description: 'Trop de requêtes' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async retry(@Param('serviceChainId', ParseUUIDPipe) id: string) {
    await this.serviceChainService.retry(id)
  }

  @Get(':serviceChainId/flows')
  @UseGuards(UserGuard)
  @RequireAdminPermission('ListSystem')
  @ApiOperation({ summary: 'Liste les flux d une chaîne de services', operationId: 'ServiceChains.getServiceChainFlows' })
  @ApiParam({ name: 'serviceChainId', required: true, description: 'Identifiant de la chaîne de services' })
  @ApiOkResponse({ schema: apiRef('ServiceChainFlowsSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async getFlows(@Param('serviceChainId', ParseUUIDPipe) id: string) {
    return this.serviceChainService.getFlows(id)
  }
}
