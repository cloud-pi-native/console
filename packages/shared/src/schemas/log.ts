import { z } from 'zod'
import { AtDatesToStringExtend, CoerceBooleanSchema } from './_utils.js'

export const CleanLogSchema = z.object({
  id: z.string()
    .describe('ID of the log.'),
  data: z.object({
    failed: z.boolean().or(z.array(z.string())).optional()
      .describe('Services that failed, or whether the operation failed.'),
    warning: z.string().array().optional()
      .describe('Services that answered with a warning.'),
    totalExecutionTime: z.number().optional()
      .describe('Duration of the operation, in milliseconds.'),
    messageResume: z.string().optional()
      .describe('Summary of the result, with the error of each failed service.'),
  }).strip()
    .describe('Result of the operation.'),
  action: z.string()
    .describe('Name of the operation.'),
  userId: z.string().nullable()
    .describe('ID of the user who started the operation, null for the console itself.'),
})
  .extend(AtDatesToStringExtend)

const LogDataSchema = z.looseObject({
  args: z.any().optional()
    .describe('Data the operation was run with.'),
  failed: z.boolean().or(z.array(z.string())).optional()
    .describe('Services that failed, or whether the operation failed.'),
  warning: z.string().array().optional()
    .describe('Services that answered with a warning.'),
  results: z.any().optional()
    .describe('Result of each service, by service name.'),
  totalExecutionTime: z.number().optional()
    .describe('Duration of the operation, in milliseconds.'),
  messageResume: z.string().optional()
    .describe('Summary of the result, with the error of each failed service.'),
})

export const LogSchema = z.object({
  id: z.string()
    .describe('ID of the log.'),
  data: LogDataSchema.transform(({ config: _, ...data }) => data).pipe(LogDataSchema)
    .describe('Data and result of the operation.'),
  action: z.string()
    .describe('Name of the operation.'),
  userId: z.string().nullable()
    .describe('ID of the user who started the operation, null for the console itself.'),
  requestId: z.string().nullable()
    .describe('ID of the HTTP request that started the operation.'),
  projectId: z.string().nullable()
    .describe('ID of the project the operation is about.'),
})
  .extend(AtDatesToStringExtend)

export const GetLogsQuerySchema = z.object({
  offset: z.coerce.number<number>()
    .describe('Number of logs to skip, from the most recent.'),
  limit: z.coerce.number<number>()
    .describe('Maximum number of logs to return.'),
  projectId: z.string().optional()
    .describe('Only return the logs of this project.'),
  clean: CoerceBooleanSchema.default(true)
    .describe('Leave out the data and the detailed results of the operations.'),
})

export const PaginatedLogsSchema = z.object({
  total: z.number()
    .describe('Number of logs matching the query, all pages included.'),
  logs: LogSchema.array().or(CleanLogSchema.array())
    .describe('Logs of the page, from the most recent.'),
})

export type Log = z.infer<typeof LogSchema>
export type CleanLog = z.infer<typeof CleanLogSchema>
export type GetLogsQuery = z.infer<typeof GetLogsQuerySchema>
export type GetLogsQueryInput = z.input<typeof GetLogsQuerySchema>
