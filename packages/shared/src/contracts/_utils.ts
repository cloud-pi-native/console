import { z } from 'zod'
import { tokenHeaderName } from '../utils/const.js'

export const EmptySchema = z.object({})

export const ErrorSchema = z.lazy(() => z.object({
  message: z.string()
    .optional(),
  // `error` / `stack` payloads are handler-specific: carried untyped via passthrough
}).passthrough())

export const baseHeaders = z.object({
  [tokenHeaderName]: z.string().min(1).optional(),
})
