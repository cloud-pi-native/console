import { z } from 'zod'
import { CoerceBooleanSchema, dateToString, ExpirationDateSchema, permissionLevelSchema } from './_utils.js'
import { UserSchema } from './user.js'

export const TokenSchema = z.object({
  id: z.string().uuid(),
  name: z.string()
    .max(32, { message: 'Ne peut dépasser 32 caractères' })
    .min(2, { message: 'Ne peut faire moins de 2 caractères' })
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, { message: 'Le nom ne peut être constitué que de caractères minuscules, de chiffres et de tirets (-)' }),
  lastUse: dateToString.nullable(),
  createdAt: dateToString,
  owner: UserSchema
    .pick({ email: true, firstName: true, lastName: true, id: true, type: true })
    .optional()
    .nullable(),
  status: z.enum(['active', 'revoked', 'inactive']),
})

// Admin Token section
export const AdminTokenSchema = TokenSchema
  .extend({
    expirationDate: dateToString.nullable(),
    permissions: permissionLevelSchema,
  })

export const ExposedAdminTokenSchema = AdminTokenSchema.extend({
  password: z.string(),
})

// PAT section
export const PersonalAccessTokenSchema = TokenSchema.extend({
  expirationDate: dateToString,
})

export const ExposedPersonalAccessTokenSchema = TokenSchema.extend({
  password: z.string(),
})

export const CreateAdminTokenBodySchema = AdminTokenSchema
  .pick({ name: true, permissions: true, expirationDate: true })
  .extend({
    expirationDate: z.string()
      .meta({ format: 'date-time' })
      .nullable()
      .transform(value => value || null)
      .pipe(ExpirationDateSchema.nullable()),
  })
  .required()

export const ListAdminTokensQuerySchema = z.object({
  withRevoked: CoerceBooleanSchema
    .optional(),
})

export const CreatePersonalAccessTokenBodySchema = PersonalAccessTokenSchema
  .pick({ name: true, expirationDate: true })
  .extend({ expirationDate: ExpirationDateSchema })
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
