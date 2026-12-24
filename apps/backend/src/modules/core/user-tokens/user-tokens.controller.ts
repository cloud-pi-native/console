import type { CreatePersonalAccessTokenBody, ExposedPersonalAccessToken, PersonalAccessToken } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { CreatePersonalAccessTokenBodySchema, ExposedPersonalAccessTokenSchema, PersonalAccessTokenSchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireUserType } from '../../infrastructure/permission/user/user-type.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { UserTokensService } from './user-tokens.service'
import { toExposedPersonalAccessToken, toPersonalAccessToken } from './user-tokens.utils'

@Controller('api/v1/user/tokens')
@RequireUser()
@RequireUserType('human')
export class UserTokensController {
  constructor(@Inject(UserTokensService) private readonly service: UserTokensService) {}

  @Get()
  @ApiOperation({
    summary: 'Get personal access tokens',
    description: 'Get the personal access tokens of the authenticated user.',
  })
  @ApiOkResponse({ standardSchema: PersonalAccessTokenSchema.array() })
  async list(@AuthUser() user: UserContext): Promise<PersonalAccessToken[]> {
    const tokens = await this.service.list(user.userId)
    return tokens.map(toPersonalAccessToken)
  }

  @Post()
  @ApiOperation({
    summary: 'Create personal access token',
    description: 'Create a personal access token for the authenticated user. Its secret value (password) is returned only in this response.',
  })
  @ApiCreatedResponse({ standardSchema: ExposedPersonalAccessTokenSchema })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body({ schema: CreatePersonalAccessTokenBodySchema }) body: CreatePersonalAccessTokenBody,
    @AuthUser() user: UserContext,
  ): Promise<ExposedPersonalAccessToken> {
    const { token, password } = await this.service.create(body, user.userId)
    return toExposedPersonalAccessToken(token, password)
  }

  @Delete(':tokenId')
  @ApiOperation({
    summary: 'Delete personal access token',
    description: 'Delete a personal access token of the authenticated user by its ID.',
  })
  @ApiParam({ name: 'tokenId', type: String, format: 'uuid', description: 'ID of the token.' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('tokenId', ParseUUIDPipe) tokenId: string,
    @AuthUser() user: UserContext,
  ): Promise<void> {
    return this.service.delete(tokenId, user.userId)
  }
}
