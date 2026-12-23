// Builds a plausible example value from an OpenAPI 3.0 schema, so that every
// request body, parameter and response of the Swagger UI comes with a sample.

type Schema = Record<string, any>

const maxDepth = 10

const sampleDateTime = '2026-01-15T09:30:00.000Z'
const sampleDate = '2026-01-15'
const sampleEmail = 'prenom.nom@interieur.gouv.fr'
const sampleUrl = 'https://exemple.numerique-interieur.fr'

// Stable fake UUID derived from the field name: the same field always gets the
// same value, and two different fields in one example get different values.
export function sampleUuid(seed: string): string {
  let hash = 0x811C9DC5
  let hex = ''
  for (let round = 0; hex.length < 32; round++) {
    for (const char of `${seed}#${round}`) {
      hash ^= char.charCodeAt(0)
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
    hex += hash.toString(16).padStart(8, '0')
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function isPlainObject(value: unknown): value is Schema {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function matchesPattern(value: string, pattern: string | undefined): boolean {
  if (!pattern) return true
  try {
    return new RegExp(pattern).test(value)
  } catch {
    return true
  }
}

function stringCandidate(schema: Schema, name: string): string {
  switch (schema.format) {
    case 'uuid': return sampleUuid(name)
    case 'email': return sampleEmail
    case 'date-time': return sampleDateTime
    case 'date': return sampleDate
    case 'uri':
    case 'url': return sampleUrl
  }
  const lower = name.toLowerCase()
  if (lower === 'id' || /[a-z]id$/.test(lower) || /[a-z]Id$/.test(name)) return sampleUuid(name)
  if (lower.includes('email')) return sampleEmail
  if (/(?:url|uri|link|href)$/.test(lower)) return sampleUrl
  if (lower === 'date' || /[a-z](?:At|Date|Login|Use)$/.test(name)) return sampleDateTime
  if (lower.includes('password') || lower.includes('secret') || lower.includes('token')) return '********'
  if (lower.includes('description')) return 'Description de l\'exemple'
  if (lower.includes('version')) return '1.0.0'
  if (lower === 'firstname') return 'Prénom'
  if (lower === 'lastname') return 'Nom'
  if (lower.includes('name') || lower === 'label' || lower === 'title') return 'exemple'
  if (lower === 'key') return 'cle'
  if (lower === 'value') return 'valeur'
  return 'exemple'
}

function stringExample(schema: Schema, name: string): string {
  let value = stringCandidate(schema, name)
  if (!matchesPattern(value, schema.pattern)) {
    value = ['exemple', 'exemple-1', 'exemple1', 'EXEMPLE', 'a', '1', sampleUuid(name)]
      .find(candidate => matchesPattern(candidate, schema.pattern)) ?? value
  }
  if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
    value = value.padEnd(schema.minLength, 'x')
  }
  if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
    value = value.slice(0, schema.maxLength)
  }
  return value
}

function numberExample(schema: Schema, integer: boolean): number {
  let value: number
  // OpenAPI 3.0 exclusiveMinimum is a boolean modifier of minimum, 3.1 a number
  if (typeof schema.minimum === 'number') value = schema.exclusiveMinimum === true ? schema.minimum + 1 : schema.minimum
  else if (typeof schema.exclusiveMinimum === 'number') value = schema.exclusiveMinimum + 1
  else value = 1
  if (typeof schema.maximum === 'number' && value > schema.maximum) value = schema.maximum
  return integer ? Math.ceil(value) : value
}

function objectExample(schema: Schema, depth: number): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, property] of Object.entries<Schema>(schema.properties ?? {})) {
    const value = exampleFromSchema(property, key, depth + 1)
    if (value !== undefined) result[key] = value
  }
  if (isPlainObject(schema.additionalProperties) && !schema.properties) {
    const value = exampleFromSchema(schema.additionalProperties, 'value', depth + 1)
    if (value !== undefined) result.cle = value
  }
  return result
}

export function exampleFromSchema(schema: Schema | undefined, name = '', depth = 0): unknown {
  if (!isPlainObject(schema) || depth > maxDepth) return undefined
  if ('example' in schema) return schema.example
  if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0]
  if ('default' in schema) return schema.default
  if ('const' in schema) return schema.const
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum.find(value => value !== null) ?? schema.enum[0]

  for (const key of ['anyOf', 'oneOf'] as const) {
    if (Array.isArray(schema[key]) && schema[key].length) {
      const branches: Schema[] = schema[key]
      const branch = branches.find(candidate => candidate.type !== 'null') ?? branches[0]
      return exampleFromSchema(branch, name, depth + 1)
    }
  }
  if (Array.isArray(schema.allOf) && schema.allOf.length) {
    const parts = schema.allOf.map((part: Schema) => exampleFromSchema(part, name, depth + 1))
    return parts.every(isPlainObject) ? Object.assign({}, ...parts) : parts.find(part => part !== undefined)
  }

  const type = Array.isArray(schema.type) ? schema.type.find((candidate: string) => candidate !== 'null') : schema.type
  switch (type) {
    case 'object': return objectExample(schema, depth)
    case 'array': {
      const item = exampleFromSchema(schema.items, name, depth + 1)
      return item === undefined ? [] : [item]
    }
    case 'string': return stringExample(schema, name)
    case 'integer': return numberExample(schema, true)
    case 'number': return numberExample(schema, false)
    case 'boolean': return true
    case 'null': return null
  }
  if (isPlainObject(schema.properties)) return objectExample(schema, depth)
  return undefined
}
