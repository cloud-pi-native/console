import type { CreateAdminTokenBody } from '@cpn-console/shared'
import { CoerceBooleanSchema, CreateAdminTokenBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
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
  async list(@Query('withRevoked', new ZodValidationPipe(CoerceBooleanSchema.optional())) withRevoked?: boolean) {
    const tokens = await this.service.list(withRevoked === true)
    return tokens.map(toAdminToken)
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireAdminPermission('ManageAdminToken')
  async create(
    @Body(new ZodValidationPipe(CreateAdminTokenBodySchema)) data: CreateAdminTokenBody,
  ) {
    const { token, password } = await this.service.create(data)
    return toExposedAdminToken(token, password)
  }

  @Delete(':tokenId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAdminPermission('ManageAdminToken')
  async revoke(@Param('tokenId', ParseUUIDPipe) tokenId: string): Promise<void> {
    return this.service.revoke(tokenId)
  }
}
