import { z } from 'zod'
import { isAtLeastTomorrow } from '../utils/functions.js'

// JSON Schema cannot describe a transform or a date: piping them into the
// schema of their result lets Nest document the contracts by itself.
export const CoerceBooleanSchema = z.boolean()
  .or(z.enum(['true', 'false']))
  .transform(value => value === true || value === 'true')
  .pipe(z.boolean())

const DateTimeStringSchema = z.string().meta({ format: 'date-time' })

export const dateToString = z.string()
  .or(z.date())
  .transform(value => value instanceof Date ? value.toISOString() : value)
  .pipe(DateTimeStringSchema)

export const CoerceDateToStringSchema = z.coerce.date<string | Date>()
  .transform(date => date.toISOString())
  .pipe(DateTimeStringSchema)

export const AtDatesToStringExtend = {
  updatedAt: dateToString
    .describe('Date of the last update.'),
  createdAt: dateToString
    .describe('Creation date.'),
}
// Permissions travel as a decimal string on the wire. Rejecting anything else
// here makes every contract that derives from this schema answer 400 instead
// of letting `BigInt()` blow up with a 500 downstream.
export const permissionLevelSchema = z.coerce.string<string>()
  .refine(value => /^\d+$/.test(value), { message: 'Permissions doit être un entier' })

export const UuidOrCsvUuidSchema = z.string()
  .refine((value) => {
    return !value
      .split(',')
      .some(uuid => !z.string().uuid().safeParse(uuid).success)
  })
  .transform(value => value.split(','))

export const ExpirationDateSchema = DateTimeStringSchema
  .pipe(z.coerce.date<string>()
    .refine(value => isAtLeastTomorrow(value), { message: 'Date d\'expiration trop courte' }))
