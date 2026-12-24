import { z } from 'zod'
import { CoerceBooleanSchema, dateToString, ExpirationDateSchema, permissionLevelSchema } from './_utils.js'
import { UserSchema } from './user.js'

export const TokenSchema = z.object({
  id: z.string().uuid()
    .describe('ID of the token.'),
  name: z.string()
    .max(32, { message: 'Ne peut dépasser 32 caractères' })
    .min(2, { message: 'Ne peut faire moins de 2 caractères' })
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, { message: 'Le nom ne peut être constitué que de caractères minuscules, de chiffres et de tirets (-)' })
    .describe('Name of the token.'),
  lastUse: dateToString.nullable()
    .describe('Date of the last use, null if the token was never used.'),
  createdAt: dateToString
    .describe('Creation date.'),
  owner: UserSchema
    .pick({ email: true, firstName: true, lastName: true, id: true, type: true })
    .optional()
    .nullable()
    .describe('User the token acts as.'),
  status: z.enum(['active', 'revoked', 'inactive'])
    .describe('State of the token.'),
})

// Admin Token section
export const AdminTokenSchema = TokenSchema
  .extend({
    expirationDate: dateToString.nullable()
      .describe('Expiration date, null if the token never expires.'),
    permissions: permissionLevelSchema
      .describe('Administration permissions the token grants, as the decimal value of a bit field.'),
  })

export const ExposedAdminTokenSchema = AdminTokenSchema.extend({
  password: z.string()
    .describe('Secret value of the token, returned only at its creation.'),
})

// PAT section
export const PersonalAccessTokenSchema = TokenSchema.extend({
  expirationDate: dateToString
    .describe('Expiration date.'),
})

export const ExposedPersonalAccessTokenSchema = TokenSchema.extend({
  password: z.string()
    .describe('Secret value of the token, returned only at its creation.'),
})

export const CreateAdminTokenBodySchema = AdminTokenSchema
  .pick({ name: true, permissions: true, expirationDate: true })
  .extend({
    expirationDate: z.string()
      .meta({ format: 'date-time' })
      .nullable()
      .transform(value => value || null)
      .pipe(ExpirationDateSchema.nullable())
      .describe('Expiration date, from tomorrow on. Null for a token that never expires.'),
  })
  .required()

export const ListAdminTokensQuerySchema = z.object({
  withRevoked: CoerceBooleanSchema
    .optional()
    .describe('Also return the revoked tokens.'),
})

export const CreatePersonalAccessTokenBodySchema = PersonalAccessTokenSchema
  .pick({ name: true, expirationDate: true })
  .extend({ expirationDate: ExpirationDateSchema.describe('Expiration date, from tomorrow on.') })
  .required()

export type AdminToken = z.infer<typeof AdminTokenSchema>
export type ExposedAdminToken = z.infer<typeof ExposedAdminTokenSchema>
export type PersonalAccessToken = z.infer<typeof PersonalAccessTokenSchema>
export type ExposedPersonalAccessToken = z.infer<typeof ExposedPersonalAccessTokenSchema>
export type CreatePersonalAccessTokenBody = z.infer<typeof CreatePersonalAccessTokenBodySchema>
export type CreatePersonalAccessTokenBodyInput = z.input<typeof CreatePersonalAccessTokenBodySchema>
export type ListAdminTokensQuery = z.infer<typeof ListAdminTokensQuerySchema>
export type CreateAdminTokenBody = z.infer<typeof CreateAdminTokenBodySchema>
export type CreateAdminTokenBodyInput = z.input<typeof CreateAdminTokenBodySchema>
