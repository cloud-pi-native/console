import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import { Catch, HttpException, HttpStatus } from '@nestjs/common'
import { Logger } from 'nestjs-pino'

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>()

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus()
      const body = exception.getResponse()
      const normalized = typeof body === 'string'
        ? { statusCode, message: body, error: HttpStatus[statusCode] }
        : { message: undefined, error: undefined, ...body, statusCode }
      delete (normalized as Record<string, unknown>).stack
      return reply.status(statusCode).send(normalized)
    }

    this.logger.error(exception)
    return reply.status(HttpStatus.INTERNAL_SERVER_ERROR).send({ statusCode: 500, message: 'Internal Server Error' })
  }
}
