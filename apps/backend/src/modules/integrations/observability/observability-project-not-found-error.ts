import { NotFoundException } from '@nestjs/common'

export class ObservabilityProjectNotFoundError extends NotFoundException {
  constructor(message: string) {
    super(message)
    this.name = 'ObservabilityProjectNotFoundError'
  }
}

export type ObservabilityError = ObservabilityProjectNotFoundError
