import { z } from 'zod'
import { tokenHeaderName } from '../utils/const.js'

export const EmptySchema = z.object({})

// Stable identifiers a client can test, unlike the text of the error
export const problemTypes = {
  validation: 'urn:cpn:problem:validation',
  invalidRequest: 'urn:cpn:problem:invalid-request',
  unauthenticated: 'urn:cpn:problem:unauthenticated',
  forbidden: 'urn:cpn:problem:forbidden',
  notFound: 'urn:cpn:problem:not-found',
  methodNotAllowed: 'urn:cpn:problem:method-not-allowed',
  conflict: 'urn:cpn:problem:conflict',
  internal: 'urn:cpn:problem:internal',
  externalService: 'urn:cpn:problem:external-service',
  // RFC 9457: the status code says it all
  blank: 'about:blank',
} as const

// Body of every error, sent as application/problem+json (RFC 9457)
export const ErrorSchema = z.object({
  type: z.enum(problemTypes)
    .describe('Stable identifier of the kind of error.'),
  title: z.string()
    .describe('Name of the HTTP status.'),
  status: z.number()
    .describe('HTTP status code of the response.'),
  detail: z.string()
    .describe('Cause of the error, for a human reader.'),
  errors: z.object({
    detail: z.string()
      .describe('Why the value is refused.'),
    pointer: z.string().optional()
      .describe('JSON pointer to the value in the request body.'),
    parameter: z.string().optional()
      .describe('Name of the query or path parameter.'),
  }).array().optional()
    .describe('One entry per invalid value, for a validation error.'),
}).meta({ id: 'Problem' })

export type Problem = z.infer<typeof ErrorSchema>

export const baseHeaders = z.object({
  [tokenHeaderName]: z.string().min(1).optional(),
})
