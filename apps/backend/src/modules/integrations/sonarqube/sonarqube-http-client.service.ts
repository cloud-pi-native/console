import type { ConfigType } from '@nestjs/config'
import type { z } from 'zod'
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import { trace } from '@opentelemetry/api'
import { sonarqubeConfigFactory } from '../../../config/sonarqube.config'

export interface SonarqubeFetchOptions {
  method?: string
  query?: Record<string, string | number | boolean | undefined>
}

export interface SonarqubeResponse<T = unknown> {
  status: HttpStatus
  data: T | null
}

export type SonarqubeErrorKind = 'NotConfigured' | 'ClientError' | 'ServerError' | 'ParseError' | 'Unexpected'

export class SonarqubeError extends Error {
  readonly kind: SonarqubeErrorKind
  readonly status?: HttpStatus
  readonly method?: string
  readonly path?: string

  constructor(
    kind: SonarqubeErrorKind,
    message: string,
    details: { status?: HttpStatus, method?: string, path?: string } = {},
  ) {
    super(message)
    this.name = 'SonarqubeError'
    this.kind = kind
    this.status = details.status
    this.method = details.method
    this.path = details.path
  }
}

@Injectable()
export class SonarqubeHttpClientService {
  constructor(
    @Inject(sonarqubeConfigFactory.KEY) private readonly sonarqubeConfig: ConfigType<typeof sonarqubeConfigFactory>,
  ) {}

  private get apiBaseUrl(): string {
    return new URL('api/', this.sonarqubeConfig.internalUrl ?? this.sonarqubeConfig.url).toString()
  }

  private get defaultHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.sonarqubeConfig.apiToken}`,
    }
  }

  async fetch<S extends z.ZodType>(path: string, schema: S, options: SonarqubeFetchOptions = {}): Promise<SonarqubeResponse<z.infer<S>>> {
    const span = trace.getActiveSpan()
    const method = (options.method ?? 'GET').toUpperCase()
    span?.setAttribute('sonarqube.method', method)
    span?.setAttribute('sonarqube.path', path)

    const request = this.createRequest(path, method, options)
    const response = await fetch(request).catch((error) => {
      throw new SonarqubeError('Unexpected', error instanceof Error ? error.message : String(error), { method, path })
    })

    span?.setAttribute('sonarqube.http.status', response.status)
    await throwIfErrorResponse(response, { method, path })
    return handleResponse(response, schema, { method, path })
  }

  async send(path: string, options: SonarqubeFetchOptions = {}): Promise<void> {
    const span = trace.getActiveSpan()
    const method = (options.method ?? 'POST').toUpperCase()
    span?.setAttribute('sonarqube.method', method)
    span?.setAttribute('sonarqube.path', path)

    const request = this.createRequest(path, method, options)
    const response = await fetch(request).catch((error) => {
      throw new SonarqubeError('Unexpected', error instanceof Error ? error.message : String(error), { method, path })
    })
    span?.setAttribute('sonarqube.http.status', response.status)
    await throwIfErrorResponse(response, { method, path })
    // Consume the success body so Undici can reuse the underlying connection.
    await response.arrayBuffer().catch(() => undefined)
  }

  private createRequest(path: string, method: string, options: SonarqubeFetchOptions): Request {
    const url = new URL(path, this.apiBaseUrl)
    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value === undefined) continue
        url.searchParams.append(key, String(value))
      }
    }
    return new Request(url.toString(), { method, headers: this.defaultHeaders })
  }
}

function formatErrorMessage(status: number, data: unknown): string {
  const errors = (data as { errors?: { msg?: unknown }[] } | null)?.errors
  const details = Array.isArray(errors)
    ? errors.map(e => e?.msg).filter((msg): msg is string => typeof msg === 'string').join('; ')
    : ''
  return details
    ? `SonarQube API responded with status ${status}: ${details}`
    : `SonarQube API responded with status ${status}`
}

async function throwIfErrorResponse(response: Response, context: { method: string, path: string }): Promise<void> {
  if (response.status < 400) return
  const kind = response.status >= 500 ? 'ServerError' : 'ClientError'
  const contentType = response.headers.get('content-type') ?? ''
  const body: unknown = contentType.includes('application/json') ? await response.json().catch(() => undefined) : await response.text()
  throw new SonarqubeError(kind, formatErrorMessage(response.status, body), { status: response.status, method: context.method, path: context.path })
}

async function handleResponse<S extends z.ZodType>(response: Response, schema: S, context: { method: string, path: string }): Promise<SonarqubeResponse<z.infer<S>>> {
  if (response.status === HttpStatus.NO_CONTENT) return { status: response.status, data: null }
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    const body = await response.text()
    if (body !== '') {
      throw new SonarqubeError('ParseError', 'SonarQube returned a non-JSON success body', {
        status: response.status,
        method: context.method,
        path: context.path,
      })
    }
    return { status: response.status, data: null }
  }
  const parsed = schema.safeParse(await response.json())
  if (!parsed.success) {
    throw new SonarqubeError('ParseError', 'SonarQube response failed schema validation', {
      status: response.status,
      method: context.method,
      path: context.path,
    })
  }
  return { status: response.status, data: parsed.data }
}
