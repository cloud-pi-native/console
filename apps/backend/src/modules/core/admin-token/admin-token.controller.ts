import type { AdminToken, CreateAdminTokenBody, ExposedAdminToken, ListAdminTokensQuery } from '@cpn-console/shared'
import { AdminTokenSchema, CreateAdminTokenBodySchema, ExposedAdminTokenSchema, ListAdminTokensQuerySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { AdminTokenService } from './admin-token.service'
import { toAdminToken, toExposedAdminToken } from './admin-token.utils'

@Controller('api/v1/admin/tokens')
@RequireUser()
export class AdminTokenController {
  constructor(@Inject(AdminTokenService) private readonly service: AdminTokenService) {}

  @Get()
  @ApiOperation({
    summary: 'Get admin tokens',
    description: 'Get all admin tokens. Revoked tokens are listed only with withRevoked=true.',
  })
  @ApiOkResponse({ standardSchema: AdminTokenSchema.array() })
  @RequireAdminPermission('ListAdminToken')
  async list(@Query({ schema: ListAdminTokensQuerySchema }) { withRevoked }: ListAdminTokensQuery): Promise<AdminToken[]> {
    const tokens = await this.service.list(withRevoked === true)
    return tokens.map(toAdminToken)
  }

  @Post()
  @ApiOperation({
    summary: 'Create admin token',
    description: 'Create an admin token. Its secret value (password) is returned only in this response.',
  })
  @ApiCreatedResponse({ standardSchema: ExposedAdminTokenSchema })
  @HttpCode(HttpStatus.CREATED)
  @RequireAdminPermission('ManageAdminToken')
  async create(
    @Body({ schema: CreateAdminTokenBodySchema }) body: CreateAdminTokenBody,
  ): Promise<ExposedAdminToken> {
    const { token, password } = await this.service.create(body)
    return toExposedAdminToken(token, password)
  }

  @Delete(':tokenId')
  @ApiOperation({
    summary: 'Revoke admin token',
    description: 'Revoke an admin token by its ID.',
  })
  @ApiParam({ name: 'tokenId', type: String, format: 'uuid', description: 'ID of the token.' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAdminPermission('ManageAdminToken')
  async revoke(@Param('tokenId', ParseUUIDPipe) tokenId: string): Promise<void> {
    return this.service.revoke(tokenId)
  }
}
