import { z } from 'zod'
import { configProjectItemDeclaration } from './config.js'

export const pluginSchema = z.object({
  description: z.string()
    .optional(),
  title: z.string(),
  name: z.string(),
  imgSrc: z.string()
    .optional(),
  manifest: configProjectItemDeclaration.array(),
})

export const SystemSettingSchema = z.object({
  key: z.string(),
  value: z.string(),
})

export const ListSystemSettingsQuerySchema = SystemSettingSchema.pick({ key: true })
  .partial()

export const VersionSchema = z.object({
  version: z.string(),
})

export const HealthSchema = z.object({
  status: z.enum(['OK', 'KO']),
})

export const UpsertSystemSettingBodySchema = SystemSettingSchema

export type PluginSchema = z.infer<typeof pluginSchema>
export type SystemSetting = z.infer<typeof SystemSettingSchema>
export type ListSystemSettingsQuery = z.infer<typeof ListSystemSettingsQuerySchema>
export type UpsertSystemSettingBody = z.infer<typeof UpsertSystemSettingBodySchema>
export type Version = z.infer<typeof VersionSchema>
