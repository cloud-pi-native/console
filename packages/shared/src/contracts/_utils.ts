import { z } from 'zod'
import { tokenHeaderName } from '../utils/const.js'

export const EmptySchema = z.object({})

export const ErrorSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number(),
  detail: z.string().optional(),
  instance: z.string().optional(),
})

export const baseHeaders = z.object({
  [tokenHeaderName]: z.string().min(1).optional(),
})
