import { ErrorSchema } from '@cpn-console/shared'
import { HttpStatus } from '@nestjs/common'
import { ApiBadGatewayResponse } from '@nestjs/swagger'
import { createProblem } from './problem.utils'

export function ApiExternalServiceProblem(detail: string) {
  return ApiBadGatewayResponse({
    description: 'Bad Gateway: an external service failed.',
    standardSchema: ErrorSchema,
    example: createProblem(HttpStatus.BAD_GATEWAY, detail),
  })
}
