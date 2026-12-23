import { Module, StandardSchemaValidationPipe } from '@nestjs/common'
import { APP_PIPE } from '@nestjs/core'
import { AuthModule } from './auth/auth.module'
import { DatabaseModule } from './database/database.module'
import { EventsModule } from './events/events.module'
import { LoggerModule } from './logger/logger.module'
import { PermissionModule } from './permission/permission.module'

@Module({
  providers: [{ provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() }],
  imports: [AuthModule, DatabaseModule, EventsModule, LoggerModule, PermissionModule],
  exports: [AuthModule, DatabaseModule, EventsModule, LoggerModule, PermissionModule],
})
export class InfrastructureModule {}
