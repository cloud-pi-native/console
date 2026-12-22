import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { getContract } from '@cpn-console/shared'
import { describe, expect, it } from 'vitest'

const modulesDir = join(__dirname, 'modules')
const HTTP_METHODS = 'Get|Post|Put|Patch|Delete|Head|Options|All'

interface Operation {
  verb: string
  path: string
  operationId: string
  responses: string[]
}

interface Route {
  verb: string
  path: string
  httpCode: string
  file: string
}

function isOperation(value: unknown): value is { method: string, path: string, responses?: Record<string, unknown> } {
  return typeof value === 'object' && value !== null && 'method' in value && 'path' in value
}

function normalizePath(path: string) {
  return `/${path}`.replace(/\/{2,}/g, '/').replace(/\/$/, '').replace(/:\w+/g, ':id')
}

function decoratorArgument(line: string, decorator: string) {
  const match = line?.match(new RegExp(`^\\s*@${decorator}\\(([^)]*)\\)`))
  return match?.[1].match(/['"`]([^'"`]*)['"`]/)?.[1] ?? ''
}

function* controllerFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      yield* controllerFiles(full)
    } else if (entry.name.endsWith('.controller.ts')) {
      yield full
    }
  }
}

function readRoutes(file: string): Route[] {
  const lines = readFileSync(file, 'utf8').split('\n')
  const base = decoratorArgument(lines.find(line => line.includes('@Controller(')) ?? '', 'Controller')
  const routes: Route[] = []
  for (const [index, line] of lines.entries()) {
    const verbMatch = line.match(new RegExp(`^\\s*@(${HTTP_METHODS})\\(`))
    if (!verbMatch) continue
    const decorators: string[] = []
    let depth = 0
    for (const next of lines.slice(index, index + 25)) {
      const stripped = next.trim()
      if (depth <= 0 && !stripped.startsWith('@') && /^(?:async\s+)?[a-zA-Z_]\w*\s*(?:\(|<)/.test(stripped)) break
      decorators.push(next)
      depth += (next.match(/\(/g)?.length ?? 0) - (next.match(/\)/g)?.length ?? 0)
    }
    const argument = line.slice(verbMatch[0].length).replace(/\)\s*$/, '').trim().replace(/^['"`]/, '').replace(/['"`]$/, '')
    routes.push({
      verb: verbMatch[1].toUpperCase(),
      path: normalizePath(`${base}/${argument}`),
      httpCode: decorators.join('\n').match(/@HttpCode\(\s*(?:HttpStatus\.)?(\w+)\s*\)/)?.[1] ?? 'default',
      file: relative(modulesDir, file),
    })
  }
  return routes
}

function readOperations(router: unknown, prefix = ''): Operation[] {
  if (typeof router !== 'object' || router === null) return []
  return Object.entries(router).flatMap(([key, value]) => {
    if (isOperation(value)) {
      return [{
        verb: value.method.toUpperCase(),
        path: normalizePath(value.path),
        operationId: `${prefix}${key}`,
        responses: Object.keys(value.responses ?? {}),
      }]
    }
    return readOperations(value, `${prefix}${key}.`)
  })
}

const keyOf = (route: { verb: string, path: string }) => `${route.verb} ${route.path}`

function printInventory(rows: Record<string, string>[]) {
  const headers = Object.keys(rows[0])
  const widths = headers.map(header => Math.max(header.length, ...rows.map(row => row[header].length)))
  const line = (cells: string[]) => `| ${cells.map((cell, index) => cell.padEnd(widths[index])).join(' | ')} |`
  const separator = `|${widths.map(width => '-'.repeat(width + 2)).join('|')}|`
  process.stdout.write(`${[line(headers), separator, ...rows.map(row => line(headers.map(header => row[header])))].join('\n')}\n`)
}

describe('contracts parity', () => {
  it('lists every controller route with its contract operation', async () => {
    const operations = readOperations(await getContract())
    const routes = [...controllerFiles(modulesDir)].flatMap(readRoutes)
    const operationByKey = new Map(operations.map(operation => [keyOf(operation), operation]))
    const routeByKey = new Map(routes.map(route => [keyOf(route), route]))

    if (process.env.API_INVENTORY === '1') {
      printInventory([...new Set([...routeByKey.keys(), ...operationByKey.keys()])].sort().map((key) => {
        const [verb, path] = key.split(' ') as [string, string]
        const operation = operationByKey.get(key)
        const route = routeByKey.get(key)
        return {
          verb,
          path,
          operationId: operation?.operationId ?? '-',
          responses: operation?.responses.join(',') ?? '-',
          httpCode: route?.httpCode ?? '-',
          controller: route?.file ?? '-',
        }
      }))
    }

    expect([...routeByKey.keys()].filter(key => !operationByKey.has(key)).map(key => `${key} (${routeByKey.get(key)?.file})`)).toEqual([])
    expect([...operationByKey.keys()].filter(key => !routeByKey.has(key)).map(key => `${key} (${operationByKey.get(key)?.operationId})`)).toEqual([])
  })
})
