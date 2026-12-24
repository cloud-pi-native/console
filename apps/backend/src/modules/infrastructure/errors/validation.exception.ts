import type { Problem } from '@cpn-console/shared'
import { BadRequestException } from '@nestjs/common'

export type ValidationErrors = NonNullable<Problem['errors']>

export class ValidationException extends BadRequestException {
  constructor(message: string, readonly errors: ValidationErrors) {
    super(message)
  }
}
