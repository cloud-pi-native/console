import type { ConfigType } from '@nestjs/config'
import type z from 'zod'
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import { trace } from '@opentelemetry/api'
import { harborConfigFactory } from '../../../config/harbor.config'
import { encodeBasicAuth } from './registry.utils'

export type RegistryQuery = Record<string, string | number>

export interface RegistryFetchOptions {
  method?: string
  headers?: Record<string, string>
  body?: unknown
  query?: RegistryQuery
}

export interface RegistryResponse<T = unknown> {
  status: HttpStatus
  data: T | null
  // Raw error body (>= 400): unknown shape, never validated — callers that
  // need it (e.g. isRegistryConflict) read `error`, not `data`.
  error?: unknown
}

export type RegistryErrorKind
  = | 'NotConfigured'
    | 'ParseError'
    | 'Unexpected'

export class RegistryError extends Error {
  readonly kind: RegistryErrorKind
  readonly status?: HttpStatus
  readonly method?: string
  readonly path?: string
  readonly statusText?: string

  constructor(
    kind: RegistryErrorKind,
    message: string,
    details: { status?: HttpStatus, method?: string, path?: string, statusText?: string } = {},
  ) {
    super(message)
    this.name = 'RegistryError'
    this.kind = kind
    this.status = details.status
    this.method = details.method
    this.path = details.path
    this.statusText = details.statusText
  }
}

@Injectable()
export class RegistryHttpClientService {
  constructor(
    @Inject(harborConfigFactory.KEY) private readonly harborConfig: ConfigType<typeof harborConfigFactory>,
  ) {}

  private get apiBaseUrl() {
    return new URL('api/v2.0/', this.harborConfig.internalUrl ?? this.harborConfig.url).toString()
  }

  private get defaultHeaders() {
    return { Accept: 'application/json', Authorization: `Basic ${encodeBasicAuth(this.harborConfig.admin, this.harborConfig.adminPassword)}` }
  }

  async fetch<S extends z.ZodType>(
    path: string,
    schema: S,
    options: RegistryFetchOptions = {},
  ): Promise<RegistryResponse<z.infer<S>>> {
    const span = trace.getActiveSpan()
    const method = options.method ?? 'GET'
    span?.setAttribute('registry.method', method)
    span?.setAttribute('registry.path', path)

    const request = this.createRequest(path, method, options)
    const response = await fetch(request).catch((error) => {
      throw new RegistryError(
        'Unexpected',
        error instanceof Error ? error.message : String(error),
        { method, path },
      )
    })
    span?.setAttribute('registry.http.status', response.status)
    return await handleResponse(response, schema, { method, path })
  }

  private createRequest(path: string, method: string, options: RegistryFetchOptions): Request {
    const url = new URL(path, this.apiBaseUrl)
    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        url.searchParams.set(key, String(value))
      }
    }
    const headers: Record<string, string> = {
      ...this.defaultHeaders,
      ...options.headers,
    }
    let requestBody: string | undefined
    if (options.body !== undefined) {
      requestBody = JSON.stringify(options.body)
      headers['Content-Type'] = 'application/json'
    }
    return new Request(url, { method, headers, body: requestBody })
  }
}

async function handleResponse<S extends z.ZodType>(response: Response, schema: S, context: { method: string, path: string }): Promise<RegistryResponse<z.infer<S>>> {
  // Shared contract (#3197): a 204 no-content reads as null, unvalidated.
  if (response.status === HttpStatus.NO_CONTENT) return { status: response.status, data: null }
  const contentType = response.headers.get('content-type') ?? ''
  const contentTypeJson = contentType.includes('application/json')
  const body: unknown = contentTypeJson ? await response.json() : await response.text()
  // Error bodies follow a different shape than the success schema: they are
  // carried raw on `error` (unknown, never validated) and never typed as data.
  if (response.status >= 400) return { status: response.status, data: null, error: body }
  // A non-empty non-JSON success body is malformed and fails loudly; an empty
  // body still goes through the schema as null (Harbor answers some mutations
  // with an empty 200 — emptyResponseSchema = z.null()).
  if (!contentTypeJson && body !== '') {
    throw new RegistryError('ParseError', 'Registry returned a non-JSON success body', {
      status: response.status,
      method: context.method,
      path: context.path,
    })
  }
  const parsed = schema.safeParse(contentTypeJson ? body : null)
  if (!parsed.success) {
    throw new RegistryError('ParseError', 'Registry response failed schema validation', {
      status: response.status,
      method: context.method,
      path: context.path,
      statusText: response.statusText,
    })
  }
  return { status: response.status, data: parsed.data }
}
