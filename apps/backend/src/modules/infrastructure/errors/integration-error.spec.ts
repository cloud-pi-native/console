import { describe, expect, it } from 'vitest'
import { IntegrationError } from './integration-error'

describe('integrationError', () => {
  it('should be defined', () => {
    expect(new IntegrationError('nexus', 'upstream failed')).toBeDefined()
  })

  it('should carry the integration, a 502 default status and the operation', () => {
    const error = new IntegrationError('nexus', 'Request failed: GET responded 500', { operation: 'getRole' })

    expect(error.integration).toBe('nexus')
    expect(error.status).toBe(502)
    expect(error.operation).toBe('getRole')
    expect(error.name).toBe('nexusError')
  })

  it('should carry an explicit status and context with a cause', () => {
    const cause = new Error('timeout')
    const error = new IntegrationError('vault', 'AppRole login failed', { status: 503, operation: 'login', context: { attempt: 2 }, cause })

    expect(error.status).toBe(503)
    expect(error.context).toEqual({ attempt: 2 })
    expect(error.cause).toBe(cause)
  })
})
