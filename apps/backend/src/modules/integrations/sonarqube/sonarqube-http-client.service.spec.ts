import type { SonarqubeError } from './sonarqube-http-client.service'
import { BadGatewayException, HttpStatus, ServiceUnavailableException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { SonarqubeNotConfiguredError, SonarqubeUpstreamError } from './sonarqube-http-client.service'

describe('sonarqubeError', () => {
  it('should keep the error set exhaustive and deterministic', () => {
    const errors: SonarqubeError[] = [
      new SonarqubeNotConfiguredError('SonarQube integration is not configured'),
      new SonarqubeUpstreamError('Unexpected', 'fetch failed'),
    ]

    expect(errors.map(error => error.getStatus())).toEqual([HttpStatus.SERVICE_UNAVAILABLE, HttpStatus.BAD_GATEWAY])
  })
})

describe('sonarqubeUpstreamError', () => {
  it('should render upstream failures as a 502 bad gateway and carry the source context', () => {
    const error = new SonarqubeUpstreamError('ClientError', 'SonarQube API responded with status 409: conflict', { status: HttpStatus.CONFLICT, method: 'POST', path: '/api/projects/create' })

    expect(error).toBeInstanceOf(BadGatewayException)
    expect(error.getStatus()).toBe(HttpStatus.BAD_GATEWAY)
    expect(error.kind).toBe('ClientError')
    expect(error.upstreamStatus).toBe(HttpStatus.CONFLICT)
    expect(error.operation).toBe('POST /api/projects/create')
  })
})

describe('sonarqubeNotConfiguredError', () => {
  it('should render a not-configured integration as a 503 service unavailable', () => {
    const error = new SonarqubeNotConfiguredError('SonarQube integration is not configured')

    expect(error).toBeInstanceOf(ServiceUnavailableException)
    expect(error.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE)
    expect(error.kind).toBe('NotConfigured')
  })
})
