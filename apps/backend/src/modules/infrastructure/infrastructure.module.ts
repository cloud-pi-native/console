import { Module } from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import { AuthModule } from './auth/auth.module'
import { DatabaseModule } from './database/database.module'
import { AllowedMethodsService } from './errors/allowed-methods.service'
import { ProblemFilter } from './errors/problem.filter'
import { ValidationPipe } from './errors/validation.pipe'
import { EventsModule } from './events/events.module'
import { LoggerModule } from './logger/logger.module'
import { PermissionModule } from './permission/permission.module'

@Module({
  providers: [
    AllowedMethodsService,
    { provide: APP_FILTER, useClass: ProblemFilter },
    { provide: APP_PIPE, useClass: ValidationPipe },
  ],
  imports: [AuthModule, DatabaseModule, EventsModule, LoggerModule, PermissionModule],
  exports: [AuthModule, DatabaseModule, EventsModule, LoggerModule, PermissionModule],
})
export class InfrastructureModule {}
