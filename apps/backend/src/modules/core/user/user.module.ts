import { Module } from '@nestjs/common'
import { InfrastructureModule } from '../../infrastructure/infrastructure.module'
import { AppEventsModule } from '../events/app-events.module'
import { UserController } from './user.controller'
import { UserService } from './user.service'

@Module({
  imports: [AppEventsModule, InfrastructureModule],
  controllers: [UserController],
  providers: [UserService],
  exports: [UserService],
})
export class UserModule {}
