import type { CreateAdminTokenBody } from '@cpn-console/shared'
import { CoerceBooleanSchema, CreateAdminTokenBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { AdminTokenService } from './admin-token.service'
import { toAdminToken, toExposedAdminToken } from './admin-token.utils'

@Controller('api/v1/admin/tokens')
@ApiTags('admin-tokens')
@UseGuards(UserGuard)
export class AdminTokenController {
  constructor(@Inject(AdminTokenService) private readonly service: AdminTokenService) {}

  @Get()
  @RequireAdminPermission('ListAdminToken')
  @ApiOperation({ summary: 'Liste les jetons d administration', operationId: 'AdminTokens.listAdminTokens' })
  @ApiQuery({ name: 'withRevoked', required: false, description: 'Inclut les jetons révoqués' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('AdminTokenSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async list(@Query('withRevoked', new ZodValidationPipe(CoerceBooleanSchema.optional())) withRevoked?: boolean) {
    const tokens = await this.service.list(withRevoked === true)
    return tokens.map(toAdminToken)
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAdminPermission('ManageAdminToken')
  @ApiOperation({ summary: 'Crée un jeton d administration', operationId: 'AdminTokens.createAdminToken' })
  @ApiCreatedResponse({ schema: apiRef('ExposedAdminTokenSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(CreateAdminTokenBodySchema)) data: CreateAdminTokenBody,
  ) {
    const { token, password } = await this.service.create(data)
    return toExposedAdminToken(token, password)
  }

  @Delete(':tokenId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAdminPermission('ManageAdminToken')
  @ApiOperation({ summary: 'Révoque un jeton d administration', operationId: 'AdminTokens.deleteAdminToken' })
  @ApiParam({ name: 'tokenId', required: true, description: 'Identifiant du jeton' })
  @ApiNoContentResponse({ description: 'Jeton révoqué' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async revoke(@Param('tokenId', ParseUUIDPipe) tokenId: string): Promise<void> {
    return this.service.revoke(tokenId)
  }
}
