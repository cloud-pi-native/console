import type { PipeTransform } from '@nestjs/common'
import type { ZodSchema } from 'zod'
import { BadRequestException } from '@nestjs/common'

export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown) {
    const result = this.schema.safeParse(value)

    if (!result.success) {
      const messages = result.error.issues.map(issue => issue.message)
      throw new BadRequestException(
        messages.every(message => message === messages[0]) ? messages[0] : { message: messages, error: 'Bad Request' },
      )
    }

    return result.data
  }
}
