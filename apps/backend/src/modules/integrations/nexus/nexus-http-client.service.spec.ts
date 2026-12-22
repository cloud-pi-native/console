import type { NexusError } from './nexus-http-client.service'
import { BadGatewayException, ConflictException, NotFoundException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { assertNever } from '../../infrastructure/errors/exhaustive'
import { NexusConflictError, NexusNotFoundError, NexusParseError, NexusRequestError } from './nexus-http-client.service'

describe('nexusErrors', () => {
  it('should render upstream failures as a bad gateway with the status in the context', () => {
    const error = new NexusRequestError('Request failed: POST security/roles responded 400 Bad Request', {
      status: 400,
      method: 'POST',
      path: 'security/roles',
    })

    expect(error).toBeInstanceOf(BadGatewayException)
    expect(error.getStatus()).toBe(502)
    expect(error.name).toBe('NexusRequestError')
    expect(error.operation).toBe('POST security/roles')
    expect(error.context).toEqual({ status: 400, method: 'POST', path: 'security/roles' })
  })

  it('should render the upstream not-found and conflict codes from the class', () => {
    const notFound = new NexusNotFoundError('Request failed: GET security/roles/x responded 404 Not Found', { status: 404, method: 'GET', path: 'security/roles/x' })

    expect(notFound).toBeInstanceOf(NotFoundException)
    expect(notFound.getStatus()).toBe(404)
    expect(notFound.operation).toBe('GET security/roles/x')

    const conflict = new NexusConflictError('Request failed: POST security/roles responded 409 Conflict', { status: 409, method: 'POST', path: 'security/roles' })

    expect(conflict).toBeInstanceOf(ConflictException)
    expect(conflict.getStatus()).toBe(409)
  })

  it('should render malformed bodies as a bad gateway parse error', () => {
    const error = new NexusParseError('Nexus returned an unreadable JSON body', { status: 200, method: 'GET', path: 'security/users' })

    expect(error).toBeInstanceOf(BadGatewayException)
    expect(error.getStatus()).toBe(502)
    expect(error.operation).toBe('GET security/users')
  })

  it('should keep the error set exhaustive and deterministic', () => {
    const errors: NexusError[] = [
      new NexusRequestError('Request failed: POST security/roles responded 400 Bad Request', { status: 400, method: 'POST', path: 'security/roles' }),
      new NexusParseError('Nexus response failed schema validation', { status: 200, method: 'GET', path: 'security/roles' }),
      new NexusNotFoundError('Request failed: GET security/roles/x responded 404 Not Found', { status: 404, method: 'GET', path: 'security/roles/x' }),
      new NexusConflictError('Request failed: POST security/roles responded 409 Conflict', { status: 409, method: 'POST', path: 'security/roles' }),
    ]

    const statuses = errors.map((error) => {
      if (error instanceof NexusRequestError) return error.getStatus()
      if (error instanceof NexusParseError) return error.getStatus()
      if (error instanceof NexusNotFoundError) return error.getStatus()
      if (error instanceof NexusConflictError) return error.getStatus()
      return assertNever(error)
    })

    expect(statuses).toEqual([502, 502, 404, 409])
  })
})
