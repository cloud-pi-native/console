import { ContractNoBody } from '@ts-rest/core'
import { z } from 'zod'
import { apiPrefix, contractInstance } from '../api-client.js'
import { CreateZoneBodySchema, UpdateZoneBodySchema, ZoneSchema } from '../schemas/index.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const zoneContract = contractInstance.router({
  listZones: {
    method: 'GET',
    path: '',
    responses: {
      200: ZoneSchema.array(),
      400: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  createZone: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: CreateZoneBodySchema,
    responses: {
      201: ZoneSchema,
      400: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updateZone: {
    method: 'PUT',
    path: `/:zoneId`,
    pathParams: z.object({
      zoneId: z.string()
        .uuid(),
    }),
    body: UpdateZoneBodySchema,
    responses: {
      200: ZoneSchema,
      400: ErrorSchema,
      403: ErrorSchema,
      404: ErrorSchema,
      500: ErrorSchema,
    },
  },

  deleteZone: {
    method: 'DELETE',
    path: `/:zoneId`,
    body: ContractNoBody,
    pathParams: z.object({
      zoneId: z.string()
        .uuid(),
    }),
    responses: {
      204: null,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/zones`,
})
