import type { ZodError, ZodObject, ZodSafeParseResult } from 'zod'
import { fromZodError } from 'zod-validation-error'

export type SharedZodError = ZodError<Record<string, unknown>>
export type SharedSafeParseReturnType = ZodSafeParseResult<unknown>
export const parseZodError = (zodError: ZodError) => fromZodError(zodError).toString()

export function instanciateSchema<T extends ZodObject, V extends boolean>(schema: T, value: V): Record<keyof T['shape'], V | boolean> {
  // @ts-ignore the entries are built from the schema's own keys
  return Object.fromEntries(Object.keys(schema.shape).map(key => [key, value]))
}
