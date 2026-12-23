import { z } from 'zod'
import { pluginsPopulatedManifests } from './config.js'

export const serviceUrl = z.object({
  to: z.string(),
  name: z.string(),
  description: z.string()
    .optional(),
})

export const ServiceSchema = z.object({
  description: z.string()
    .optional(),
  title: z.string(),
  name: z.string(),
  imgSrc: z.string()
    .optional(),
  urls: serviceUrl.array(),
  manifest: pluginsPopulatedManifests,
})

export const permissionTarget = z.enum(['user', 'admin']).default('user')

export const ServiceHealthSchema = z.object({
  name: z.string(),
  status: z.enum(['OK', 'Dégradé', 'En échec', 'Inconnu']),
  interval: z.number(),
  lastUpdateTimestamp: z.number(),
  message: z.string(),
})

export const GetServicesQuerySchema = z.object({ permissionTarget })

export const ServiceHealthDetailsSchema = ServiceHealthSchema.extend({
  cause: z.string().optional(),
})

export type ServiceUrl = z.infer<typeof serviceUrl>
export type PermissionTarget = z.infer<typeof permissionTarget>
export type ProjectService = z.infer<typeof ServiceSchema>
export type GetServicesQuery = z.infer<typeof GetServicesQuerySchema>
export type ServiceHealth = z.infer<typeof ServiceHealthSchema>
export type ServiceHealthDetails = z.infer<typeof ServiceHealthDetailsSchema>
