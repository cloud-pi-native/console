import { z } from 'zod'
import { tokenHeaderName } from '../utils/const.js'

export const EmptySchema = z.object({})

// Body of the NestJS HTTP exceptions
export const ErrorSchema = z.object({
  statusCode: z.number(),
  // Validation errors carry one message per issue
  message: z.string().or(z.string().array()),
  // Reason of the status, absent when the exception has no message of its own
  error: z.string().optional(),
})

export const baseHeaders = z.object({
  [tokenHeaderName]: z.string().min(1).optional(),
})
