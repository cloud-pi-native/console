import type { CreateZoneBody, UpdateZoneBody, Zone } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { CreateZoneBodySchema, UpdateZoneBodySchema, ZoneSchema } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { ApiExternalServiceProblem } from '../../infrastructure/errors/problem.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUserType } from '../../infrastructure/permission/user/user-type.decorator'
import { RequireUser } from '../../infrastructure/permission/user/user.guard'
import { ZoneService } from './zone.service'
import { toZone, toZones } from './zone.utils'

@Controller('api/v1/zones')
export class ZoneController {
  constructor(@Inject(ZoneService) private readonly zoneService: ZoneService) {}

  @Get()
  @ApiOperation({
    summary: 'Get zones',
    description: 'Get all zones.',
  })
  @ApiOkResponse({ standardSchema: ZoneSchema.array() })
  async list(): Promise<Zone[]> {
    return toZones(await this.zoneService.list())
  }

  @Post()
  @ApiOperation({
    summary: 'Create zone',
    description: 'Create new zone.',
  })
  @ApiCreatedResponse({ standardSchema: ZoneSchema })
  @ApiExternalServiceProblem('Echec des services lors de la création de la zone')
  @HttpCode(HttpStatus.CREATED)
  @RequireUser()
  @RequireUserType('human')
  @RequireAdminPermission('ManageZones')
  async create(
    @Body({ schema: CreateZoneBodySchema }) body: CreateZoneBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Zone> {
    return toZone(await this.zoneService.create(body, user.userId, request.id))
  }

  @Put(':zoneId')
  @ApiOperation({
    summary: 'Update zone',
    description: 'Update a zone by its ID.',
  })
  @ApiParam({ name: 'zoneId', type: String, format: 'uuid', description: 'ID of the zone.' })
  @ApiOkResponse({ standardSchema: ZoneSchema })
  @ApiExternalServiceProblem('Echec des services lors de la mise à jour de la zone')
  @RequireUser()
  @RequireUserType('human')
  @RequireAdminPermission('ManageZones')
  async update(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @Body({ schema: UpdateZoneBodySchema }) body: UpdateZoneBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Zone> {
    return toZone(await this.zoneService.update(zoneId, body, user.userId, request.id))
  }

  @Delete(':zoneId')
  @ApiOperation({
    summary: 'Delete zone',
    description: 'Delete a zone by its ID.',
  })
  @ApiParam({ name: 'zoneId', type: String, format: 'uuid', description: 'ID of the zone.' })
  @ApiNoContentResponse()
  @ApiExternalServiceProblem('Echec des services lors de la suppression de la zone')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireUser()
  @RequireUserType('human')
  @RequireAdminPermission('ManageZones')
  async delete(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.zoneService.delete(zoneId, user.userId, request.id)
  }
}
