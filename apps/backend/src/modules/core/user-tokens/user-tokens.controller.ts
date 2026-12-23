import type { CreatePersonalAccessTokenBody } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { CreatePersonalAccessTokenBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireUserType } from '../../infrastructure/permission/user/user-type.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { UserTokensService } from './user-tokens.service'
import { toExposedPersonalAccessToken, toPersonalAccessToken } from './user-tokens.utils'

@Controller('api/v1/user/tokens')
@ApiTags('user-tokens')
@UseGuards(UserGuard)
@RequireUserType('human')
export class UserTokensController {
  constructor(@Inject(UserTokensService) private readonly service: UserTokensService) {}

  @Get()
  @ApiOperation({ summary: 'Liste les jetons d accès personnel', operationId: 'PersonalAccessTokens.listPersonalAccessTokens' })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('PersonalAccessTokenSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async list(@AuthUser() user: UserContext) {
    const tokens = await this.service.list(user.userId)
    return tokens.map(toPersonalAccessToken)
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crée un jeton d accès personnel', operationId: 'PersonalAccessTokens.createPersonalAccessToken' })
  @ApiCreatedResponse({ schema: apiRef('ExposedPersonalAccessTokenSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(CreatePersonalAccessTokenBodySchema)) data: CreatePersonalAccessTokenBody,
    @AuthUser() user: UserContext,
  ) {
    const { token, password } = await this.service.create(data, user.userId)
    return toExposedPersonalAccessToken(token, password)
  }

  @Delete(':tokenId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprime un jeton d accès personnel', operationId: 'PersonalAccessTokens.deletePersonalAccessToken' })
  @ApiParam({ name: 'tokenId', required: true, description: 'Identifiant du jeton' })
  @ApiNoContentResponse({ description: 'Jeton supprimé' })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 401, description: 'Non authentifié', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  async delete(
    @Param('tokenId', ParseUUIDPipe) tokenId: string,
    @AuthUser() user: UserContext,
  ): Promise<void> {
    return this.service.delete(tokenId, user.userId)
  }
}
