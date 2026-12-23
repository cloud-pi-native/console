import { tokenHeaderName } from '@cpn-console/shared'
import { describe, expect, it } from 'vitest'
import { buildSwaggerConfig, dsoTokenSecuritySchemeName, keycloakJwtSecuritySchemeName } from './swagger'

describe('buildSwaggerConfig', () => {
  it('declares the DSO token and Keycloak JWT security schemes', () => {
    const config = buildSwaggerConfig()

    expect(config.components?.securitySchemes).toEqual({
      [dsoTokenSecuritySchemeName]: expect.objectContaining({ type: 'apiKey', in: 'header', name: tokenHeaderName }),
      [keycloakJwtSecuritySchemeName]: expect.objectContaining({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }),
    })
  })

  it('accepts either scheme on every operation', () => {
    expect(buildSwaggerConfig().security).toEqual([
      { [dsoTokenSecuritySchemeName]: [] },
      { [keycloakJwtSecuritySchemeName]: [] },
    ])
  })
})
