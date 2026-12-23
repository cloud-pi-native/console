import { z } from 'zod'
import { AtDatesToStringExtend, CoerceBooleanSchema } from './_utils.js'

export const CleanLogSchema = z.object({
  id: z.string(),
  data: z.object({
    failed: z.boolean().or(z.array(z.string())).optional(),
    warning: z.string().array().optional(),
    totalExecutionTime: z.number().optional(),
    messageResume: z.string().optional(),
  }).strip(),
  action: z.string(),
  userId: z.string().nullable(),
})
  .extend(AtDatesToStringExtend)

const LogDataSchema = z.looseObject({
  args: z.any().optional(),
  failed: z.boolean().or(z.array(z.string())).optional(),
  warning: z.string().array().optional(),
  results: z.any().optional(),
  totalExecutionTime: z.number().optional(),
  messageResume: z.string().optional(),
})

export const LogSchema = z.object({
  id: z.string(),
  data: LogDataSchema.transform(({ config: _, ...data }) => data).pipe(LogDataSchema),
  action: z.string(),
  userId: z.string().nullable(),
  requestId: z.string().nullable(),
  projectId: z.string().nullable(),
})
  .extend(AtDatesToStringExtend)

export const GetLogsQuerySchema = z.object({
  offset: z.coerce.number<number>(),
  limit: z.coerce.number<number>(),
  projectId: z.string().optional(),
  clean: CoerceBooleanSchema.default(true),
})

export const PaginatedLogsSchema = z.object({
  total: z.number(),
  logs: LogSchema.array().or(CleanLogSchema.array()),
})

export type Log = z.infer<typeof LogSchema>
export type CleanLog = z.infer<typeof CleanLogSchema>
export type GetLogsQuery = z.infer<typeof GetLogsQuerySchema>
export type GetLogsQueryInput = z.input<typeof GetLogsQuerySchema>
