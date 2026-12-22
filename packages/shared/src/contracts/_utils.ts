import { z } from 'zod'
import { tokenHeaderName } from '../utils/const.js'

export const EmptySchema = z.object({})

export const ErrorSchema = z.object({
  statusCode: z.number(),
  message: z.union([z.string(), z.array(z.string())]).optional(),
  error: z.string().optional(),
})

export const baseHeaders = z.object({
  [tokenHeaderName]: z.string().min(1).optional(),
})
