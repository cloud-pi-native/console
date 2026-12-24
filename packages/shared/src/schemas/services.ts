import { z } from 'zod'
import { pluginsPopulatedManifests } from './config.js'

export const serviceUrl = z.object({
  to: z.string()
    .describe('URL of the link.'),
  name: z.string()
    .describe('Label of the link.'),
  description: z.string()
    .optional()
    .describe('Explanation of the link.'),
})

export const ServiceSchema = z.object({
  description: z.string()
    .optional()
    .describe('Description of the service.'),
  title: z.string()
    .describe('Display name of the service.'),
  name: z.string()
    .describe('Technical name of the service.'),
  imgSrc: z.string()
    .optional()
    .describe('URL of the service logo.'),
  urls: serviceUrl.array()
    .describe('Links to the project in the service.'),
  manifest: pluginsPopulatedManifests
    .describe('Settings of the service the caller can see.'),
})

export const permissionTarget = z.enum(['user', 'admin']).default('user')
  .describe('Whether to return the settings visible to project members or to administrators.')

export const ServiceHealthSchema = z.object({
  name: z.string()
    .describe('Name of the service.'),
  status: z.enum(['OK', 'Dégradé', 'En échec', 'Inconnu'])
    .describe('Health of the service: up, degraded, failing or unknown.'),
  interval: z.number()
    .describe('Time between two checks, in milliseconds.'),
  lastUpdateTimestamp: z.number()
    .describe('Date of the last check, in milliseconds since the Unix epoch.'),
  message: z.string()
    .describe('Result of the last check.'),
})

export const GetServicesQuerySchema = z.object({ permissionTarget })

export const ServiceHealthDetailsSchema = ServiceHealthSchema.extend({
  cause: z.string().optional()
    .describe('Cause of the failure.'),
})

export type ServiceUrl = z.infer<typeof serviceUrl>
export type PermissionTarget = z.infer<typeof permissionTarget>
export type ProjectService = z.infer<typeof ServiceSchema>
export type GetServicesQuery = z.infer<typeof GetServicesQuerySchema>
export type ServiceHealth = z.infer<typeof ServiceHealthSchema>
export type ServiceHealthDetails = z.infer<typeof ServiceHealthDetailsSchema>
