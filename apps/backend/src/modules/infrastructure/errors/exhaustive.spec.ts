import { describe, expect, it } from 'vitest'
import { assertNever } from './exhaustive'

describe('assertNever', () => {
  it('should throw on an unhandled variant at runtime', () => {
    expect(() => assertNever('unexpected' as never)).toThrow('Unhandled error variant')
  })
})
