import type { ConfigType } from '@nestjs/config'
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import { trace } from '@opentelemetry/api'
import z from 'zod'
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
    const result = await handleResponse(response, schema, { method, path })
    if (response.status >= 400) {
      const kind = response.status >= 500 ? 'ServerError' : 'ClientError'
      throw new SonarqubeError(kind, formatErrorMessage(response.status, result.data), { status: response.status, method, path })
    }
    return result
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
    if (response.status >= 400) {
      const kind = response.status >= 500 ? 'ServerError' : 'ClientError'
      const result = await handleResponse(response, z.unknown(), { method, path })
      throw new SonarqubeError(kind, formatErrorMessage(response.status, result.data), { status: response.status, method, path })
    }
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

async function handleResponse<S extends z.ZodType>(response: Response, schema: S, context: { method: string, path: string }): Promise<SonarqubeResponse<z.infer<S>>> {
  if (response.status === HttpStatus.NO_CONTENT) return { status: response.status, data: null }
  const contentType = response.headers.get('content-type') ?? ''
  const contentTypeJson = contentType.includes('application/json')
  const body: unknown = contentTypeJson ? await response.json() : await response.text()
  // Error bodies follow a different shape than the success schema: callers
  // branch on status and read them raw, so they are never validated.
  if (response.status >= 400) return { status: response.status, data: body as z.infer<S> }
  if (!contentTypeJson && body !== '') {
    throw new SonarqubeError('ParseError', 'SonarQube returned a non-JSON success body', {
      status: response.status,
      method: context.method,
      path: context.path,
    })
  }
  if (!contentTypeJson) return { status: response.status, data: null }
  // Error bodies follow a different shape than the success schema: they are
  // only formatted into the ClientError/ServerError message, never validated.
  if (response.status >= 400) return { status: response.status, data: body as z.infer<S> }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new SonarqubeError('ParseError', 'SonarQube response failed schema validation', {
      status: response.status,
      method: context.method,
      path: context.path,
    })
  }
  return { status: response.status, data: parsed.data }
}
