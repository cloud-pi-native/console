import { NotFoundException } from '@nestjs/common'

export class ArgocdClusterNotFoundError extends NotFoundException {
  readonly operation?: string

  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

// Closed error union: catch sites narrow over it and default to assertNever.
export type ArgocdError = ArgocdClusterNotFoundError
