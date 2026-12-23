import type { CreateZoneBody, UpdateZoneBody, Zone } from '@cpn-console/shared'
import type { FastifyRequest } from 'fastify'
import type { UserContext } from '../../infrastructure/auth/auth-user.decorator'
import { zoneContract } from '@cpn-console/shared'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { apiRef } from '../../../swagger/schemas'
import { AuthUser } from '../../infrastructure/auth/auth-user.decorator'
import { RequireAdminPermission } from '../../infrastructure/permission/user/user-admin-permission.decorator'
import { RequireUserType } from '../../infrastructure/permission/user/user-type.decorator'
import { UserGuard } from '../../infrastructure/permission/user/user.guard'
import { ZodValidationPipe } from '../../infrastructure/pipe/zod-validation.pipe'
import { ZoneService } from './zone.service'
import { toZone, toZones } from './zone.utils'

@Controller('api/v1/zones')
@ApiTags('zones')
export class ZoneController {
  constructor(@Inject(ZoneService) private readonly zoneService: ZoneService) {}

  @Get()
  @ApiOperation({ summary: 'Liste les zones', operationId: 'Zones.listZones', security: [] })
  @ApiOkResponse({ schema: { type: 'array', items: apiRef('ZoneSchema') } })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async list(): Promise<Zone[]> {
    return toZones(await this.zoneService.list())
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(UserGuard)
  @RequireUserType('human')
  @RequireAdminPermission('ManageZones')
  @ApiOperation({ summary: 'Crée une zone', operationId: 'Zones.createZone' })
  @ApiCreatedResponse({ schema: apiRef('ZoneSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async create(
    @Body(new ZodValidationPipe(zoneContract.createZone.body)) body: CreateZoneBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Zone> {
    return toZone(await this.zoneService.create(body, user.userId, request.id))
  }

  @Put(':zoneId')
  @UseGuards(UserGuard)
  @RequireUserType('human')
  @RequireAdminPermission('ManageZones')
  @ApiOperation({ summary: 'Met à jour une zone', operationId: 'Zones.updateZone' })
  @ApiParam({ name: 'zoneId', required: true, description: 'Identifiant de la zone' })
  @ApiOkResponse({ schema: apiRef('ZoneSchema') })
  @ApiResponse({ status: 400, description: 'Requête invalide', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 403, description: 'Accès refusé', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 404, description: 'Introuvable', schema: apiRef('ErrorSchema') })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async update(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @Body(new ZodValidationPipe(zoneContract.updateZone.body)) body: UpdateZoneBody,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<Zone> {
    return toZone(await this.zoneService.update(zoneId, body, user.userId, request.id))
  }

  @Delete(':zoneId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(UserGuard)
  @RequireUserType('human')
  @RequireAdminPermission('ManageZones')
  @ApiOperation({ summary: 'Supprime une zone', operationId: 'Zones.deleteZone' })
  @ApiParam({ name: 'zoneId', required: true, description: 'Identifiant de la zone' })
  @ApiNoContentResponse({ description: 'Zone supprimée' })
  @ApiResponse({ status: 500, description: 'Erreur interne du serveur', schema: apiRef('ErrorSchema') })
  async delete(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @AuthUser() user: UserContext,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    return this.zoneService.delete(zoneId, user.userId, request.id)
  }
}
