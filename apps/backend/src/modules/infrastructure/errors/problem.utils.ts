import type { Problem } from '@cpn-console/shared'
import { STATUS_CODES } from 'node:http'
import { problemTypes } from '@cpn-console/shared'
import { GitbeakerRequestError } from '@gitbeaker/requester-utils'
import { NetworkError as KeycloakError } from '@keycloak/keycloak-admin-client'
import { HttpException, HttpStatus } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { ExternalServiceError } from './external-service.error'
import { ValidationException } from './validation.exception'

export const problemMediaType = 'application/problem+json'

const typesByStatus = new Map<number, Problem['type']>([
  [HttpStatus.BAD_REQUEST, problemTypes.invalidRequest],
  [HttpStatus.UNAUTHORIZED, problemTypes.unauthenticated],
  [HttpStatus.FORBIDDEN, problemTypes.forbidden],
  [HttpStatus.NOT_FOUND, problemTypes.notFound],
  [HttpStatus.METHOD_NOT_ALLOWED, problemTypes.methodNotAllowed],
  [HttpStatus.CONFLICT, problemTypes.conflict],
  [HttpStatus.INTERNAL_SERVER_ERROR, problemTypes.internal],
  [HttpStatus.BAD_GATEWAY, problemTypes.externalService],
])

// https://www.prisma.io/docs/orm/reference/error-reference
const databaseProblems = new Map([
  ['P2000', { status: HttpStatus.BAD_REQUEST, detail: 'Une valeur est trop longue' }],
  ['P2002', { status: HttpStatus.CONFLICT, detail: 'Une ressource avec cette valeur existe déjà' }],
  ['P2003', { status: HttpStatus.CONFLICT, detail: 'Une ressource liée est introuvable ou encore utilisée' }],
  ['P2018', { status: HttpStatus.NOT_FOUND, detail: 'Ressource introuvable' }],
  ['P2020', { status: HttpStatus.BAD_REQUEST, detail: 'Une valeur est hors limites' }],
  ['P2023', { status: HttpStatus.BAD_REQUEST, detail: 'Identifiant invalide' }],
  ['P2025', { status: HttpStatus.NOT_FOUND, detail: 'Ressource introuvable' }],
  ['P2033', { status: HttpStatus.BAD_REQUEST, detail: 'Une valeur est hors limites' }],
])

const ExceptionBodySchema = z.object({ message: z.string().or(z.string().array()) })

export function createProblem(status: number, detail: string): Problem {
  const title = STATUS_CODES[status] ?? 'Error'
  return { type: typesByStatus.get(status) ?? problemTypes.blank, title, status, detail }
}

export function toProblem(exception: unknown): Problem {
  if (exception instanceof ValidationException) {
    return {
      ...createProblem(HttpStatus.BAD_REQUEST, exception.message),
      type: problemTypes.validation,
      errors: exception.errors,
    }
  }
  if (exception instanceof HttpException) {
    return createProblem(exception.getStatus(), getExceptionDetail(exception))
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const problem = databaseProblems.get(exception.code)
    if (problem) return createProblem(problem.status, problem.detail)
  }
  if (isExternalServiceError(exception)) {
    return createProblem(HttpStatus.BAD_GATEWAY, 'Un service externe a échoué')
  }
  return createProblem(HttpStatus.INTERNAL_SERVER_ERROR, 'Une erreur interne est survenue')
}

function getExceptionDetail(exception: HttpException): string {
  const body = ExceptionBodySchema.safeParse(exception.getResponse())
  if (!body.success) return exception.message
  return [body.data.message].flat().join('\n')
}

function isExternalServiceError(exception: unknown): boolean {
  return exception instanceof ExternalServiceError
    || exception instanceof KeycloakError
    || exception instanceof GitbeakerRequestError
}
