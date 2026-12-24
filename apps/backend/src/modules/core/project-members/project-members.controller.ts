import type { AddMemberBody, Member, PatchMembersBody } from '@cpn-console/shared'
import type { ProjectContext } from '../../infrastructure/permission/project/project.guard'
import { AddMemberBodySchema, MemberSchema, PatchMembersBodySchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Logger, Param, Patch, Post } from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { RequireProjectLocked } from '../../infrastructure/permission/project/project-locked.decorator'
import { RequireProjectPermission } from '../../infrastructure/permission/project/project-permission.decorator'
import { RequireProjectStatus } from '../../infrastructure/permission/project/project-status.decorator'
import { Project } from '../../infrastructure/permission/project/project.decorator'
import { RequireProject } from '../../infrastructure/permission/project/project.guard'
import { ProjectMembersService } from './project-members.service'
import { generateProjectMember } from './project-members.utils'

@ApiParam({ name: 'projectId', type: String, format: 'uuid', description: 'ID of the project.' })
@Controller('api/v1/projects/:projectId/members')
@RequireProject()
export class ProjectMembersController {
  private readonly logger = new Logger(ProjectMembersController.name)

  constructor(
    @Inject(ProjectMembersService) private readonly projectMembers: ProjectMembersService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get project members',
    description: 'Get the members of a project.',
  })
  @ApiOkResponse({ standardSchema: MemberSchema.array() })
  @RequireProjectPermission('ListMembers')
  async list(
    @Project() project: ProjectContext,
  ): Promise<Member[]> {
    return (await this.projectMembers.list(project.id)).map(generateProjectMember)
  }

  @Post()
  @ApiOperation({
    summary: 'Add project member',
    description: 'Add a user to a project, by email or user ID, and return the updated list of members.',
  })
  @ApiCreatedResponse({ standardSchema: MemberSchema.array() })
  @HttpCode(HttpStatus.CREATED)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageMembers')
  async add(
    @Body({ schema: AddMemberBodySchema }) body: AddMemberBody,
    @Project() project: ProjectContext,
  ): Promise<Member[]> {
    const members = await this.projectMembers.add(project.id, body)
    this.logger.log(`projectMembers.add completed (memberCount=${members.length})`)
    return members.map(generateProjectMember)
  }

  @Patch()
  @ApiOperation({
    summary: 'Update project members',
    description: 'Set the roles of several project members at once and return the updated list of members.',
  })
  @ApiOkResponse({ standardSchema: MemberSchema.array() })
  @HttpCode(HttpStatus.OK)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageMembers')
  async patch(
    @Body({ schema: PatchMembersBodySchema }) body: PatchMembersBody,
    @Project() project: ProjectContext,
  ): Promise<Member[]> {
    const members = await this.projectMembers.patch(project.id, body)
    this.logger.log(`projectMembers.patchMembers completed (projectId=${project.id}, memberCount=${members.length})`)
    return members.map(generateProjectMember)
  }

  @Delete('/:userId')
  @ApiOperation({
    summary: 'Remove project member',
    description: 'Remove a user from a project.',
  })
  @ApiParam({ name: 'userId', type: String, format: 'uuid', description: 'ID of the member.' })
  @ApiOkResponse({ standardSchema: MemberSchema.array() })
  @HttpCode(HttpStatus.OK)
  @RequireProjectStatus('initializing', 'created', 'failed', 'warning')
  @RequireProjectLocked(false)
  @RequireProjectPermission('ManageMembers')
  async remove(
    @Project() project: ProjectContext,
    @Param('userId') userId: string,
  ): Promise<Member[]> {
    const members = await this.projectMembers.remove(project.id, userId)
    this.logger.log(`projectMembers.remove completed (projectId=${project.id}, userId=${userId}, memberCount=${members.length})`)
    return members.map(generateProjectMember)
  }
}
