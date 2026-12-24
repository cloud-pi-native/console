import type { ArgumentsHost } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Catch, HttpStatus, Inject, Logger } from '@nestjs/common'
import { BaseExceptionFilter } from '@nestjs/core'
import { AllowedMethodsService } from './allowed-methods.service'
import { createProblem, problemMediaType, toProblem } from './problem.utils'

/** Answers every error with a problem (RFC 9457), and never with the internals of an unexpected one. */
@Catch()
export class ProblemFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name)

  constructor(@Inject(AllowedMethodsService) private readonly allowedMethods: AllowedMethodsService) {
    super()
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const request = host.switchToHttp().getRequest<FastifyRequest>()
    const reply = host.switchToHttp().getResponse<FastifyReply>()
    if (reply.sent) return super.catch(exception, host)

    const allowed = request.is404 ? this.allowedMethods.list(request.url) : []
    const problem = allowed.length
      ? createProblem(HttpStatus.METHOD_NOT_ALLOWED, `La méthode ${request.method} n'est pas disponible sur ce chemin`)
      : toProblem(exception)

    if (problem.status >= HttpStatus.INTERNAL_SERVER_ERROR) this.logger.error(exception)
    if (problem.status === HttpStatus.METHOD_NOT_ALLOWED) reply.header('allow', allowed.join(', '))
    if (problem.status === HttpStatus.UNAUTHORIZED) reply.header('www-authenticate', 'Bearer realm="console"')
    void reply.status(problem.status).header('content-type', problemMediaType).send(problem)
  }
}
