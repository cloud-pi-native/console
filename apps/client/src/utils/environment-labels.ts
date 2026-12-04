import type { EnvironmentLabels } from '@cpn-console/shared'
import { EnvironmentLabelKeySchema, EnvironmentLabelsSchema, EnvironmentLabelValueSchema } from '@cpn-console/shared'

export interface EnvironmentLabelRow {
  key: string
  value: string
}

export interface EnvironmentLabelRowErrors {
  key?: string
  value?: string
}

export function toLabelRows(labels: EnvironmentLabels | undefined): EnvironmentLabelRow[] {
  return Object.entries(labels ?? {}).map(([key, value]) => ({ key, value }))
}

/** Lignes entièrement vides ignorées : une ligne ajoutée puis laissée vide ne bloque pas l'enregistrement. */
function filledRows(rows: EnvironmentLabelRow[]): EnvironmentLabelRow[] {
  return rows.filter(row => row.key.trim() !== '' || row.value.trim() !== '')
}

export function toLabels(rows: EnvironmentLabelRow[]): EnvironmentLabels {
  return Object.fromEntries(filledRows(rows).map(row => [row.key.trim(), row.value.trim()]))
}

function firstIssue(result: { success: boolean, error?: { issues: { message: string }[] } }): string | undefined {
  return result.success ? undefined : result.error?.issues[0]?.message
}

/** Erreurs par ligne (même index que `rows`), y compris les clés en double. */
export function getLabelRowErrors(rows: EnvironmentLabelRow[]): EnvironmentLabelRowErrors[] {
  const keyCounts = new Map<string, number>()
  for (const row of filledRows(rows)) {
    keyCounts.set(row.key.trim(), (keyCounts.get(row.key.trim()) ?? 0) + 1)
  }
  return rows.map((row) => {
    const key = row.key.trim()
    const value = row.value.trim()
    if (key === '' && value === '') return {}
    return {
      key: key === ''
        ? 'La clé est obligatoire'
        : (keyCounts.get(key) ?? 0) > 1
            ? 'Cette clé est déjà utilisée'
            : firstIssue(EnvironmentLabelKeySchema.safeParse(key)),
      value: firstIssue(EnvironmentLabelValueSchema.safeParse(value)),
    }
  })
}

export function getLabelsError(rows: EnvironmentLabelRow[]): string | undefined {
  if (getLabelRowErrors(rows).some(errors => errors.key || errors.value)) {
    return 'Certains labels sont invalides'
  }
  return firstIssue(EnvironmentLabelsSchema.safeParse(toLabels(rows)))
}
