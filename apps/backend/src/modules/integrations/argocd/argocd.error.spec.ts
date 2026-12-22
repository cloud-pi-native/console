import type { ArgocdError } from './argocd.error'
import { describe, expect, it } from 'vitest'
import { ArgocdClusterNotFoundError } from './argocd.error'

describe('argocdClusterNotFoundError', () => {
  it('should carry a 404 status from the NotFoundException base', () => {
    expect(new ArgocdClusterNotFoundError('Cluster not found for event (clusterId=42)').getStatus()).toBe(404)
  })

  it('should carry the operation naming the failing call', () => {
    const error = new ArgocdClusterNotFoundError('Cluster not found for event (clusterId=42)', 'syncCluster')

    expect(error.operation).toBe('syncCluster')
  })

  it('should keep the error set exhaustive and deterministic', () => {
    const errors: ArgocdError[] = [new ArgocdClusterNotFoundError('Cluster not found for event (clusterId=42)')]

    expect(errors.map(error => error.getStatus())).toEqual([404])
  })
})
