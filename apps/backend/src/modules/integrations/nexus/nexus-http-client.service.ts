import type { ConfigType } from '@nestjs/config'
import type z from 'zod'
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import { trace } from '@opentelemetry/api'
import { nexusConfigFactory } from '../../../config/nexus.config'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'

export interface NexusFetchOptions {
  method?: string
  body?: unknown
  headers?: Record<string, string>
}

export interface NexusResponse<T = unknown> {
  status: HttpStatus
  data: T | null
}

export type NexusErrorKind
  = | 'NotConfigured'
    | 'HttpError'
    | 'ParseError'
    | 'Unexpected'

export class NexusError extends Error {
  readonly kind: NexusErrorKind
  readonly status?: HttpStatus
  readonly method?: string
  readonly path?: string
  readonly statusText?: string

  constructor(
    kind: NexusErrorKind,
    message: string,
    details: { status?: HttpStatus, method?: string, path?: string, statusText?: string } = {},
  ) {
    super(message)
    this.name = 'NexusError'
    this.kind = kind
    this.status = details.status
    this.method = details.method
    this.path = details.path
    this.statusText = details.statusText
  }
}

@Injectable()
export class NexusHttpClientService {
  constructor(
    @Inject(nexusConfigFactory.KEY) private readonly nexusConfig: ConfigType<typeof nexusConfigFactory>,
  ) {}

  @StartActiveSpan()
  async fetch<S extends z.ZodType>(path: string, schema: S, options: NexusFetchOptions = {}): Promise<NexusResponse<z.infer<S>>> {
    const method = options.method ?? 'GET'
    const response = await this.execute(path, method, options)
    const result = await handleResponse(response, schema, { method, path })
    if (!response.ok) {
      throw new NexusError('HttpError', `Request failed: ${method} ${path} responded ${result.status} ${response.statusText}`, {
        status: result.status,
        method,
        path,
        statusText: response.statusText,
      })
    }
    return result
  }

  async send(path: string, options: NexusFetchOptions = {}): Promise<void> {
    const method = options.method ?? 'GET'
    const response = await this.execute(path, method, options)
    if (!response.ok) {
      await response.text().catch(() => '')
      throw new NexusError('HttpError', `Request failed: ${method} ${path} responded ${response.status} ${response.statusText}`, {
        status: response.status,
        method,
        path,
        statusText: response.statusText,
      })
    }
    await response.text().catch(() => undefined)
  }

  private async execute(path: string, method: string, options: NexusFetchOptions): Promise<Response> {
    const span = trace.getActiveSpan()
    span?.setAttribute('nexus.method', method)
    span?.setAttribute('nexus.path', path)

    const request = this.createRequest(path, method, options)
    const response = await fetch(request).catch((error) => {
      throw new NexusError(
        'Unexpected',
        error instanceof Error ? error.message : String(error),
        { method, path },
      )
    })
    span?.setAttribute('nexus.http.status', response.status)
    return response
  }

  private get apiBaseUrl() {
    return new URL('service/rest/v1/', this.nexusConfig.internalUrl ?? this.nexusConfig.url).toString()
  }

  private get basicAuth() {
    const raw = `${this.nexusConfig.admin}:${this.nexusConfig.adminPassword}`
    return Buffer.from(raw, 'utf8').toString('base64')
  }

  private createRequest(path: string, method: string, options?: NexusFetchOptions): Request {
    const url = new URL(path, this.apiBaseUrl).toString()
    const headers: Record<string, string> = {
      Authorization: `Basic ${this.basicAuth}`,
      ...options?.headers,
    }
    let requestBody: string | undefined
    if (options?.body !== undefined) {
      if (typeof options.body === 'string') {
        requestBody = options.body
        headers['Content-Type'] = 'text/plain'
      } else {
        requestBody = JSON.stringify(options.body)
        headers['Content-Type'] = 'application/json'
      }
    }
    return new Request(url, { method, headers, body: requestBody })
  }
}

async function handleResponse<S extends z.ZodType>(response: Response, schema: S, context: { method: string, path: string }): Promise<NexusResponse<z.infer<S>>> {
  if (response.status === HttpStatus.NO_CONTENT) return { status: response.status, data: null }
  const contentType = response.headers.get('content-type') ?? ''
  const contentTypeJson = contentType.includes('application/json')
  const body: unknown = contentTypeJson ? await response.json() : await response.text()
  // Error bodies follow a different shape than the success schema: callers
  // branch on status and read them raw, so they are never validated.
  if (response.status >= 400) return { status: response.status, data: body as z.infer<S> }
  if (!contentTypeJson && body !== '') {
    throw new NexusError('ParseError', 'Nexus returned a non-JSON success body', {
      status: response.status,
      method: context.method,
      path: context.path,
    })
  }
  if (!contentTypeJson) return { status: response.status, data: null }
  // Error bodies follow a different shape than the success schema: fetch
  // turns them into HttpError right after, so they are never validated.
  if (response.status >= 400) return { status: response.status, data: body as z.infer<S> }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new NexusError('ParseError', 'Nexus response failed schema validation', {
      method: context.method,
      path: context.path,
      status: response.status,
      statusText: response.statusText,
    })
  }
  return { status: response.status, data: parsed.data }
}
