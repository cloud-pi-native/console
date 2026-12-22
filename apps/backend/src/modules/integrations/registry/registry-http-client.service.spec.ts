import type { RegistryError } from './registry-http-client.service'
import { ConflictException, HttpStatus, NotFoundException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { assertNever } from '../../infrastructure/errors/exhaustive'
import { RegistryProjectNotFoundError, RegistryRobotAlreadyExistsError, RegistryUpstreamError } from './registry-http-client.service'

describe('registryErrors', () => {
  it('should map the robot already exists error to a 409 conflict', () => {
    const error = new RegistryRobotAlreadyExistsError('robot$project+ro')

    expect(error).toBeInstanceOf(ConflictException)
    expect(error.getStatus()).toBe(HttpStatus.CONFLICT)
    expect(error.robotName).toBe('robot$project+ro')
    expect(error.message).toBe('Harbor robot already exists (robot$project+ro)')
  })

  it('should map the project not found error to a 404 not found', () => {
    const error = new RegistryProjectNotFoundError('Harbor project test not found', { method: 'GET', path: 'projects/test' })

    expect(error).toBeInstanceOf(NotFoundException)
    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND)
    expect(error.context).toEqual({ method: 'GET', path: 'projects/test' })
  })

  it('should map the upstream error to a 502 with the operation and context', () => {
    const error = new RegistryUpstreamError('Harbor delete robot failed (500)', {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      method: 'DELETE',
      path: 'robots/42',
      statusText: 'Internal Server Error',
    })

    expect(error.getStatus()).toBe(HttpStatus.BAD_GATEWAY)
    expect(error.operation).toBe('DELETE robots/42')
    expect(error.context).toEqual({ status: HttpStatus.INTERNAL_SERVER_ERROR, method: 'DELETE', path: 'robots/42', statusText: 'Internal Server Error' })
  })

  it('should keep the error set exhaustive and deterministic', () => {
    const statuses = (errors: RegistryError[]): number[] => errors.map((error) => {
      if (error instanceof RegistryUpstreamError) return error.getStatus()
      if (error instanceof RegistryRobotAlreadyExistsError) return error.getStatus()
      if (error instanceof RegistryProjectNotFoundError) return error.getStatus()
      return assertNever(error)
    })

    expect(statuses([
      new RegistryUpstreamError('Harbor list failed (500)', { status: HttpStatus.INTERNAL_SERVER_ERROR, method: 'GET', path: 'robots' }),
      new RegistryRobotAlreadyExistsError('robot$project+ro'),
      new RegistryProjectNotFoundError('Harbor project test not found'),
    ])).toEqual([HttpStatus.BAD_GATEWAY, HttpStatus.CONFLICT, HttpStatus.NOT_FOUND])
  })
})
