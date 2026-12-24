import type { ArgumentMetadata, PipeTransform } from '@nestjs/common'
import { Injectable, StandardSchemaValidationPipe } from '@nestjs/common'
import { ValidationException } from './validation.exception'

interface Issue {
  message: string
  path?: readonly (PropertyKey | { key: PropertyKey })[]
}

// The caller chooses how many invalid values it sends
const maxErrors = 50

/** Checks the inputs against the schema of their decorator, and tells which value is wrong. */
@Injectable()
export class ValidationPipe implements PipeTransform {
  private readonly body = new StandardSchemaValidationPipe({
    exceptionFactory: (issues: readonly Issue[]) => new ValidationException(
      'Le corps de la requête n\'est pas valide',
      issues.slice(0, maxErrors).map(issue => ({ detail: issue.message, pointer: toJsonPointer(issue) })),
    ),
  })

  private readonly parameters = new StandardSchemaValidationPipe({
    exceptionFactory: (issues: readonly Issue[]) => new ValidationException(
      'Les paramètres de la requête ne sont pas valides',
      issues.slice(0, maxErrors).map(issue => ({ detail: issue.message, parameter: listKeys(issue).join('.') || undefined })),
    ),
  })

  transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    return (metadata.type === 'body' ? this.body : this.parameters).transform(value, metadata)
  }
}

function listKeys({ path = [] }: Issue): string[] {
  return path.map(segment => String(typeof segment === 'object' ? segment.key : segment))
}

// RFC 6901, as a URI fragment
function toJsonPointer(issue: Issue): string {
  return ['#', ...listKeys(issue).map(key => encodeURIComponent(key.replaceAll('~', '~0').replaceAll('/', '~1')))].join('/')
}
