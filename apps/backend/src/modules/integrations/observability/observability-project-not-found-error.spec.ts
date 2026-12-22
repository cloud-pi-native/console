import type { ObservabilityError } from './observability-project-not-found-error'
import { NotFoundException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { ObservabilityProjectNotFoundError } from './observability-project-not-found-error'

describe('observabilityProjectNotFoundError', () => {
  it('should raise a 404 not-found HttpException', () => {
    const error = new ObservabilityProjectNotFoundError('Project not found')

    expect(error).toBeInstanceOf(NotFoundException)
    expect(error.getStatus()).toBe(404)
    expect(error.message).toBe('Project not found')
    expect(error.name).toBe('ObservabilityProjectNotFoundError')
  })

  it('should keep the error set exhaustive and deterministic', () => {
    const error: ObservabilityError = new ObservabilityProjectNotFoundError('Project not found')

    expect(error.getStatus()).toBe(404)
  })
})
