import { BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common'
import { describe, expect, it, vi } from 'vitest'
import { AllExceptionsFilter } from './all-exceptions.filter'

function hostWith(replySend: ReturnType<typeof vi.fn>) {
  const reply = { status: vi.fn().mockReturnThis(), send: replySend }
  return {
    filter: new AllExceptionsFilter({ error: vi.fn() } as never),
    host: { switchToHttp: () => ({ getResponse: () => reply }) } as never,
  }
}

describe('allExceptionsFilter', () => {
  it('should normalize a string HttpException body', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)

    filter.catch(new NotFoundException('Cluster not found'), host)

    expect(send).toHaveBeenCalledWith({ statusCode: 404, message: 'Cluster not found', error: 'Not Found' })
  })

  it('should add statusCode to an object body missing it and drop the stack', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)
    const exception = new BadRequestException({ message: ['a', 'b'], error: 'Bad Request', stack: 'secret' })
    exception.stack = 'secret'

    filter.catch(exception, host)

    expect(send).toHaveBeenCalledWith({ message: ['a', 'b'], error: 'Bad Request', statusCode: 400 })
  })

  it('should map an unknown error to a generic 500 without internals', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)

    filter.catch(new Error('database password is hunter2'), host)

    expect(send).toHaveBeenCalledWith({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal Server Error' })
  })

  it('should map a thrown non-error value to a generic 500', () => {
    const send = vi.fn()
    const { filter, host } = hostWith(send)

    filter.catch('boom', host)

    expect(send).toHaveBeenCalledWith({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal Server Error' })
  })
})
