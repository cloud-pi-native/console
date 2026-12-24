import { z } from 'zod'
import { tokenHeaderName } from '../utils/const.js'

export const EmptySchema = z.object({})

// Body of the NestJS HTTP exceptions
export const ErrorSchema = z.object({
  statusCode: z.number()
    .describe('HTTP status code of the response.'),
  message: z.string().or(z.string().array())
    .describe('Cause of the error, or one "field: issue" entry per invalid value.'),
  error: z.string().optional()
    .describe('Name of the HTTP status, absent when the error has no message of its own.'),
})

export const baseHeaders = z.object({
  [tokenHeaderName]: z.string().min(1).optional(),
})
