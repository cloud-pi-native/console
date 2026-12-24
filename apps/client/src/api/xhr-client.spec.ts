import { describe, expect, it, vi } from 'vitest'
import { getErrorMessage } from './xhr-client'

vi.mock('@/utils/keycloak/keycloak.js', () => ({ getKeycloak: vi.fn() }))

describe('getErrorMessage', () => {
  it('should return the cause of the error', () => {
    expect(getErrorMessage({ type: 'urn:cpn:problem:conflict', title: 'Conflict', status: 409, detail: 'Le projet est archivé' })).toBe('Le projet est archivé')
  })

  it('should name every invalid value', () => {
    const message = getErrorMessage({
      type: 'urn:cpn:problem:validation',
      title: 'Bad Request',
      status: 400,
      detail: 'Le corps de la requête n\'est pas valide',
      errors: [{ detail: 'Requis', pointer: '#/name' }, { detail: 'Trop grand', parameter: 'limit' }, { detail: 'Invalide', pointer: '#' }],
    })

    expect(message).toBe('Le corps de la requête n\'est pas valide\nname : Requis\nlimit : Trop grand\nInvalide')
  })

  it('should not trust another body, such as the page of a proxy', () => {
    expect(getErrorMessage('<html>502</html>')).toBe('Erreur inconnue')
    expect(getErrorMessage(null)).toBe('Erreur inconnue')
  })
})
