import { NotFoundException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { ArgocdError } from './argocd.error'

describe('argocdError', () => {
  it('should carry a 502 status from the BadGatewayException base', () => {
    expect(new ArgocdError('Argo CD API request failed').getStatus()).toBe(502)
  })

  it('should carry a 404 status from the Nest NotFoundException', () => {
    expect(new NotFoundException('Cluster not found for event').getStatus()).toBe(404)
  })
})
