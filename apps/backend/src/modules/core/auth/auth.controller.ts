import type { User } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { UserSchema } from '@cpn-console/shared'
import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTemporaryRedirectResponse } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { toContractUser } from '../user/user.utils'
import { AuthUserService } from './auth.service'

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthUserService) private readonly authUserService: AuthUserService) {}

  @Get()
  @ApiOperation({
    summary: 'Login',
    description: 'OIDC callback to signin or signup',
  })
  @ApiOkResponse({ standardSchema: UserSchema })
  @ApiTemporaryRedirectResponse()
  @RequireUser()
  async auth(@AuthUser() user: UserContext): Promise<User> {
    const contractUser = toContractUser(await this.authUserService.getUser(user.userId))
    return user.adminRoleIds === undefined
      ? contractUser
      : { ...contractUser, adminRoleIds: user.adminRoleIds }
  }
}
