import { environmentLabelsMaxCount } from '@cpn-console/shared'
import { describe, expect, it } from 'vitest'
import { getLabelRowErrors, getLabelsError, toLabelRows, toLabels } from './environment-labels.js'

describe('environment labels', () => {
  it('should convert labels to rows and back', () => {
    const labels = { team: 'alpha', 'example.com/cost-center': '1234' }

    expect(toLabels(toLabelRows(labels))).toEqual(labels)
    expect(toLabelRows(undefined)).toEqual([])
  })

  it('should ignore empty rows and trim keys and values', () => {
    expect(toLabels([{ key: ' team ', value: ' alpha ' }, { key: '', value: '' }])).toEqual({ team: 'alpha' })
    expect(getLabelsError([{ key: '', value: '' }])).toBeUndefined()
  })

  it('should accept an empty value', () => {
    expect(getLabelRowErrors([{ key: 'monitoring', value: '' }])).toEqual([{ key: undefined, value: undefined }])
  })

  it('should require a key when a value is set', () => {
    expect(getLabelRowErrors([{ key: '', value: 'alpha' }])[0].key).toBe('La clé est obligatoire')
  })

  it('should reject duplicated keys', () => {
    const errors = getLabelRowErrors([{ key: 'team', value: 'alpha' }, { key: 'team', value: 'beta' }])

    expect(errors.map(error => error.key)).toEqual(['Cette clé est déjà utilisée', 'Cette clé est déjà utilisée'])
    expect(getLabelsError([{ key: 'team', value: 'alpha' }, { key: 'team', value: 'beta' }])).toBe('Certains labels sont invalides')
  })

  it.each([
    'pod-security.kubernetes.io/enforce',
    'kubernetes.io/metadata.name',
    'app.kubernetes.io/managed-by',
    'k8s.io/whatever',
    'security.openshift.io/scc.podSecurityLabelSync',
    'openshift.io/cluster-monitoring',
    'dso/project',
  ])('should reject the reserved key %s', (key) => {
    expect(getLabelRowErrors([{ key, value: 'x' }])[0].key).toMatch(/réservée/)
  })

  it.each([
    'Team Name',
    'a/b/c',
    '-team',
    `${'a'.repeat(64)}`,
    'Example.com/team',
  ])('should reject the invalid key %s', (key) => {
    expect(getLabelRowErrors([{ key, value: 'x' }])[0].key).toMatch(/invalide/)
  })

  it.each(['with space', 'a'.repeat(64), '-start', 'end-'])('should reject the invalid value %s', (value) => {
    expect(getLabelRowErrors([{ key: 'team', value }])[0].value).toMatch(/invalide/)
  })

  it('should limit the number of labels', () => {
    const rows = Array.from({ length: environmentLabelsMaxCount + 1 }, (_, i) => ({ key: `label${i}`, value: 'x' }))

    expect(getLabelsError(rows)).toBe(`${environmentLabelsMaxCount} labels maximum par environnement`)
    expect(getLabelsError(rows.slice(1))).toBeUndefined()
  })
})
