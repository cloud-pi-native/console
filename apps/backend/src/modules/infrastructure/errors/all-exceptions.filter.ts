import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import type { Logger } from 'nestjs-pino'
import { STATUS_CODES } from 'node:http'
import { Catch, HttpException, HttpStatus } from '@nestjs/common'

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp()
    const reply = http.getResponse<FastifyReply>()
    const request = http.getRequest<{ url?: string, raw?: { url?: string } }>()
    const instance = request.raw?.url ?? request.url

    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const body = exception.getResponse()
      const problem: Record<string, unknown> = {
        type: 'about:blank',
        title: STATUS_CODES[status] ?? 'Internal Server Error',
        status,
        instance,
      }
      const fields = typeof body === 'string' ? {} : (body as Record<string, unknown>)
      const detail = typeof body === 'string' ? body : fields.message
      if (typeof detail === 'string') problem.detail = detail
      for (const key of ['integration', 'operation', 'source'] as const) {
        if (fields[key] !== undefined) problem[key] = fields[key]
      }
      return reply.status(status).type('application/problem+json').send(problem)
    }

    this.logger.error(exception)
    return reply.status(HttpStatus.INTERNAL_SERVER_ERROR).type('application/problem+json').send({
      type: 'about:blank',
      title: 'Internal Server Error',
      status: 500,
      detail: 'Internal Server Error',
      instance,
    })
  }
}
