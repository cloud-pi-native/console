import type { User } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { Controller, Get, Inject, UseGuards } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { toContractUser } from '../user/user.utils'
import { AuthUserService } from './auth.service'

@Controller('api/v1/auth')
@ApiTags('auth')
export class AuthController {
  constructor(@Inject(AuthUserService) private readonly authUserService: AuthUserService) {}

  @Get()
  @UseGuards(UserGuard)
  @ApiOperation({ summary: 'Identifie l utilisateur courant', operationId: 'Users.auth', security: [] })
  @ApiOkResponse({ schema: apiRef('UserSchema') })
  @ApiResponse({ status: 307, description: 'Redirection vers la connexion' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async auth(@AuthUser() user: UserContext): Promise<User> {
    const contractUser = toContractUser(await this.authUserService.getUser(user.userId))
    return user.adminRoleIds === undefined
      ? contractUser
      : { ...contractUser, adminRoleIds: user.adminRoleIds }
  }
}
