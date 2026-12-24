import { z } from 'zod'

const configItemBase = z.object({
  key: z.string().min(2).regex(/[a-z-]/)
    .describe('Key of the setting, unique within the service.'),
  description: z.string().optional()
    .describe('Explanation of the setting.'),
  title: z.string()
    .describe('Display name of the setting.'),
  section: z.string().optional()
    .describe('Heading the setting is grouped under.'),
})

const projectVisibilty = z.object({
  permissions: z.object({
    user: z.object({
      read: z.boolean()
        .describe('Whether project members see the setting.'),
      write: z.boolean()
        .describe('Whether project members can change the setting.'),
    })
      .describe('Rights of the project members.'),
    admin: z.object({
      read: z.boolean()
        .describe('Whether administrators see the setting.'),
      write: z.boolean()
        .describe('Whether administrators can change the setting.'),
    })
      .describe('Rights of the console administrators.'),
  })
    .describe('Who can read and change the setting.'),
})

const globalVisibilty = z.object({
  permissions: z.object({
    user: z.object({
      read: z.boolean()
        .describe('Whether project members see the setting.'),
      write: z.boolean().refine(value => !value, { message: 'global params can\'t be user writable' })
        .describe('Always false: only administrators change a global setting.'),
    })
      .describe('Rights of the project members.'),
    admin: z.object({
      read: z.boolean()
        .describe('Whether administrators see the setting.'),
      write: z.boolean()
        .describe('Whether administrators can change the setting.'),
    })
      .describe('Rights of the console administrators.'),
  })
    .describe('Who can read and change the setting.'),
})

export const ENABLED = 'enabled'
export const DISABLED = 'disabled'
export const DEFAULT = 'default'

export const atomicValidators = {
  switch: z.enum([DISABLED, DEFAULT, ENABLED]),
  // eslint-disable-next-line regexp/prefer-w, regexp/use-ignore-case
  text: z.string().trim().regex(/[a-zA-Z-_0-9 ]*/),
}

export type SwitchParam = z.infer<typeof atomicValidators.switch>

const configItemSwitch = z.object({
  kind: z.literal('switch')
    .describe('Setting with three positions.'),
  value: atomicValidators.switch
    .describe('Current position. "default" leaves the choice to the service.'),
  initialValue: atomicValidators.switch
    .describe('Position before any change.'),
}).merge(configItemBase)

const configItemInput = z.object({
  kind: z.literal('text')
    .describe('Free text setting.'),
  value: atomicValidators.text
    .describe('Current text.'),
  placeholder: z.string().optional()
    .describe('Example shown when the text is empty.'),
}).merge(configItemBase)

const configGlobalItemDeclaration = z.discriminatedUnion('kind', [
  configItemSwitch.merge(globalVisibilty),
  configItemInput.merge(globalVisibilty),
])

export type PluginConfigItem = z.infer<typeof configGlobalItemDeclaration>

export const configProjectItemDeclaration = z.discriminatedUnion('kind', [
  configItemSwitch.merge(projectVisibilty),
  configItemInput.merge(projectVisibilty),
])

export const pluginConfig = z.object({
  global: configGlobalItemDeclaration.array()
    .describe('Settings that apply to every project.'),
  project: configProjectItemDeclaration.array()
    .describe('Settings specific to each project.'),
})

export type PluginConfig = z.infer<typeof pluginConfig>

export const pluginsPopulatedManifests = pluginConfig.partial()
export type PluginsPopulatedManifests = z.infer<typeof pluginsPopulatedManifests>

export const UpdatePluginsConfigBodySchema = z.record(z.string(), z.record(z.string(), z.string()))
  .describe('Values of the settings, by service name then by setting key.')
export type UpdatePluginsConfigBody = z.infer<typeof UpdatePluginsConfigBodySchema>
