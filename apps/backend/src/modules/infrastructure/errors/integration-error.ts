import { HttpStatus } from '@nestjs/common'

export interface IntegrationErrorDetails {
  status?: HttpStatus
  operation?: string
  context?: Record<string, unknown>
  cause?: unknown
}

export class IntegrationError extends Error {
  readonly integration: string
  readonly status: HttpStatus
  readonly operation?: string
  readonly context?: Record<string, unknown>

  constructor(integration: string, message: string, details: IntegrationErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause })
    this.name = `${integration}Error`
    this.integration = integration
    this.status = details.status ?? HttpStatus.BAD_GATEWAY
    this.operation = details.operation
    this.context = details.context
  }
}
