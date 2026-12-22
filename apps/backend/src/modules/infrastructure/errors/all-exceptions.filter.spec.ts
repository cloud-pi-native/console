import { BadGatewayException, BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common'
import { describe, expect, it, vi } from 'vitest'
import { AllExceptionsFilter } from './all-exceptions.filter'

function hostWith(replySend: ReturnType<typeof vi.fn>) {
  const reply = { status: vi.fn().mockReturnThis(), type: vi.fn().mockReturnThis(), send: replySend }
  return {
    filter: new AllExceptionsFilter({ error: vi.fn() } as never),
    reply,
    host: {
      switchToHttp: () => ({ getResponse: () => reply, getRequest: () => ({ url: '/api/v1/x' }) }),
    } as never,
  }
}

describe('allExceptionsFilter', () => {
  it('should normalize a string HttpException body', () => {
    const send = vi.fn()
    const { filter, host, reply } = hostWith(send)

    filter.catch(new NotFoundException('Cluster not found'), host)

    expect(reply.status).toHaveBeenCalledWith(404)
    expect(reply.type).toHaveBeenCalledWith('application/problem+json')
    expect(send).toHaveBeenCalledWith({ type: 'about:blank', title: 'Not Found', status: 404, detail: 'Cluster not found', instance: '/api/v1/x' })
  })

  it('should render an object body as a problem without the stack', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)
    const exception = new BadRequestException({ message: ['a', 'b'], error: 'Bad Request', stack: 'secret' })
    exception.stack = 'secret'

    filter.catch(exception, host)

    expect(send).toHaveBeenCalledWith({ type: 'about:blank', title: 'Bad Request', status: 400, instance: '/api/v1/x' })
  })

  it('should map an unknown error to a generic 500 without internals', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)

    filter.catch(new Error('database password is hunter2'), host)

    expect(send).toHaveBeenCalledWith({ type: 'about:blank', title: 'Internal Server Error', status: HttpStatus.INTERNAL_SERVER_ERROR, detail: 'Internal Server Error', instance: '/api/v1/x' })
  })

  it('should map a thrown non-error value to a generic 500', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)

    filter.catch('boom', host)

    expect(send).toHaveBeenCalledWith({ type: 'about:blank', title: 'Internal Server Error', status: HttpStatus.INTERNAL_SERVER_ERROR, detail: 'Internal Server Error', instance: '/api/v1/x' })
  })

  it('should render a BadGatewayException as a problem with the core fields only', () => {
    const send = vi.fn()
    const { filter, host, reply } = hostWith(send)

    filter.catch(new BadGatewayException('Upstream unavailable'), host)

    expect(reply.status).toHaveBeenCalledWith(502)
    expect(reply.type).toHaveBeenCalledWith('application/problem+json')
    expect(send).toHaveBeenCalledWith({ type: 'about:blank', title: 'Bad Gateway', status: 502, detail: 'Upstream unavailable', instance: '/api/v1/x' })
  })
})
