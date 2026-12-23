import type { GetLogsQuery } from '@cpn-console/shared'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import type { LogPage } from './log.service'
import { AdminAuthorized, GetLogsQuerySchema, PaginatedLogsSchema } from '@cpn-console/shared'
import { Controller, ForbiddenException, Get, Inject, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { ProjectPermissionLoaderService } from '../../infrastructure/permission/project/project-loader.service'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { LogService } from './log.service'

@Controller('api/v1/logs')
@RequireUser()
export class LogController {
  constructor(
    @Inject(LogService) private readonly logs: LogService,
    @Inject(ProjectPermissionLoaderService) private readonly projectLoader: ProjectPermissionLoaderService,
  ) {}

  @Get('')
  @ApiOperation({
    summary: 'Get logs',
    description: 'Retrieved all logs.',
  })
  @ApiOkResponse({ standardSchema: PaginatedLogsSchema })
  async getLogs(
    @Query({ schema: GetLogsQuerySchema }) query: GetLogsQuery,
    @AuthUser() user: UserContext,
  ): Promise<LogPage> {
    const isSystemAdmin = AdminAuthorized.ListSystem(user.adminPermissions ?? 0n)
    let effectiveQuery = query

    if (!isSystemAdmin) {
      if (!query.projectId) {
        throw new ForbiddenException()
      }

      const project = await this.projectLoader.load(
        { params: { projectId: query.projectId } } as Parameters<ProjectPermissionLoaderService['load']>[0],
        user.userId,
        { includePermissions: true, includeLocked: false, includeStatus: false },
      )

      if (!project.projectPermissions) {
        throw new ForbiddenException()
      }

      effectiveQuery = { ...query, clean: true }
    }

    return this.logs.getLogs(effectiveQuery)
  }
}
