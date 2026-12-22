import type { VaultError } from './vault-http-client.service'
import { BadGatewayException, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { assertNever } from '../../infrastructure/errors/exhaustive'
import { VaultRequestError, VaultSecretNotFoundError, VaultUnavailableError } from './vault-http-client.service'

describe('vault errors', () => {
  it('should raise a 404 NotFound exception for a missing secret', () => {
    const error = new VaultSecretNotFoundError('Not Found', { method: 'GET', path: 'v1/secret/data/app' })

    expect(error).toBeInstanceOf(NotFoundException)
    expect(error.getStatus()).toBe(404)
    expect(error.kind).toBe('NotFound')
    expect(error.method).toBe('GET')
    expect(error.path).toBe('v1/secret/data/app')
  })

  it('should raise a 503 ServiceUnavailable exception for an unavailable Vault', () => {
    const error = new VaultUnavailableError('Request failed', { method: 'GET', path: 'v1/sys/health', statusText: 'Service Unavailable', reasons: ['sealed'] })

    expect(error).toBeInstanceOf(ServiceUnavailableException)
    expect(error.getStatus()).toBe(503)
    expect(error.kind).toBe('HttpError')
    expect(error.statusText).toBe('Service Unavailable')
    expect(error.reasons).toEqual(['sealed'])
  })

  it('should carry the upstream status on a request error and default to a 502 BadGateway exception', () => {
    const upstream = new VaultRequestError('HttpError', 'Request failed', { status: 403, method: 'POST', path: 'v1/auth/approle/login' })

    expect(upstream).toBeInstanceOf(BadGatewayException)
    expect(upstream.getStatus()).toBe(403)
    expect(upstream.kind).toBe('HttpError')

    const fallback = new VaultRequestError('InvalidResponse', 'Missing "data" field')

    expect(fallback.getStatus()).toBe(502)
    expect(fallback.kind).toBe('InvalidResponse')
  })

  it('should keep the error set exhaustive and deterministic', () => {
    const errors: VaultError[] = [
      new VaultSecretNotFoundError('Not Found', { method: 'GET', path: 'v1/secret/data/app' }),
      new VaultRequestError('InvalidResponse', 'Missing "data" field'),
      new VaultUnavailableError('Request failed'),
    ]

    const statuses = errors.map((error) => {
      if (error instanceof VaultSecretNotFoundError) return error.getStatus()
      if (error instanceof VaultRequestError) return error.getStatus()
      if (error instanceof VaultUnavailableError) return error.getStatus()
      return assertNever(error)
    })

    expect(statuses.sort((a, b) => a - b)).toEqual([404, 502, 503])
  })
})
