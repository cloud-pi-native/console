import { apiPrefix, contractInstance } from '../api-client.js'
import { HealthSchema, ListSystemSettingsQuerySchema, pluginSchema, SystemSettingSchema, UpdatePluginsConfigBodySchema, UpsertSystemSettingBodySchema, VersionSchema } from '../schemas/index.js'
import { baseHeaders, ErrorSchema } from './_utils.js'

export const systemContract = contractInstance.router({
  getVersion: {
    method: 'GET',
    path: `/version`,
    responses: {
      200: VersionSchema,
      500: ErrorSchema,
    },
  },

  getHealth: {
    method: 'GET',
    path: `/healthz`,
    responses: {
      200: HealthSchema,
      500: ErrorSchema,
    },
  },
}, {
  pathPrefix: `${apiPrefix}`,
})

export const systemPluginContract = contractInstance.router({
  getPluginsConfig: {
    method: 'GET',
    path: '',
    responses: {
      200: pluginSchema.array(),
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },

  updatePluginsConfig: {
    method: 'POST',
    path: '',
    body: UpdatePluginsConfigBodySchema,
    responses: {
      204: null,
      400: ErrorSchema,
      401: ErrorSchema,
      403: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/system/plugins`,
})

export const systemSettingsContract = contractInstance.router({
  listSystemSettings: {
    method: 'GET',
    path: '',
    query: ListSystemSettingsQuerySchema,
    responses: {
      200: SystemSettingSchema.array(),
      500: ErrorSchema,
    },
  },

  upsertSystemSetting: {
    method: 'POST',
    path: '',
    contentType: 'application/json',
    body: UpsertSystemSettingBodySchema,
    responses: {
      201: SystemSettingSchema,
      400: ErrorSchema,
      401: ErrorSchema,
      500: ErrorSchema,
    },
  },
}, {
  baseHeaders,
  pathPrefix: `${apiPrefix}/system/settings`,
})
