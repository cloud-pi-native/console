import { registerAs } from '@nestjs/config'
import z from 'zod'
import { flag, truthySchema } from './config.utils'

const baseFeatureSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  CI: flag(truthySchema.default('false')),
  SERVER_HOST: z.string().default('localhost'),
  SERVER_PORT: z.string().default('0').transform(Number),
  APP_VERSION: z.string().default('unknown'),
  CONTACT_EMAIL: z.string().default('cloudpinative-relations@interieur.gouv.fr'),
  DB_URL: z.string().url(),
  PROJECTS_ROOT_DIR: z.string().default(''),
}).transform((raw) => {
  return {
    isTest: raw.NODE_ENV === 'test',
    isDev: raw.NODE_ENV === 'development',
    isCI: raw.CI,
    isProd: raw.NODE_ENV === 'production',
    serverHost: raw.SERVER_HOST,
    serverPort: raw.SERVER_PORT,
    appVersion: raw.NODE_ENV === 'production' ? raw.APP_VERSION : 'dev',
    contactEmail: raw.CONTACT_EMAIL,
    dbUrl: raw.DB_URL,
    projectsRootDir: raw.PROJECTS_ROOT_DIR,
  }
})

export type BaseConfig = z.infer<typeof baseFeatureSchema>

export const baseConfigFactory = registerAs('base', () => baseFeatureSchema.parse(process.env))
