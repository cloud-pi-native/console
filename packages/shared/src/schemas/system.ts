import { z } from 'zod'
import { configProjectItemDeclaration } from './config.js'

export const pluginSchema = z.object({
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
  manifest: configProjectItemDeclaration.array()
    .describe('Global settings of the service.'),
})

export const SystemSettingSchema = z.object({
  key: z.string()
    .describe('Key of the setting.'),
  value: z.string()
    .describe('Value of the setting.'),
})

export const ListSystemSettingsQuerySchema = SystemSettingSchema.pick({ key: true })
  .partial()

export const VersionSchema = z.object({
  version: z.string()
    .describe('Version of the console, "dev" outside production.'),
})

export const HealthSchema = z.object({
  status: z.enum(['OK', 'KO'])
    .describe('Health of the API.'),
})

export const UpsertSystemSettingBodySchema = SystemSettingSchema

export type PluginSchema = z.infer<typeof pluginSchema>
export type SystemSetting = z.infer<typeof SystemSettingSchema>
export type ListSystemSettingsQuery = z.infer<typeof ListSystemSettingsQuerySchema>
export type UpsertSystemSettingBody = z.infer<typeof UpsertSystemSettingBodySchema>
export type Version = z.infer<typeof VersionSchema>
