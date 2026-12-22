import type { ConfigType } from '@nestjs/config'
import type z from 'zod'
import { BadGatewayException, ConflictException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common'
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
  // Raw error body (>= 400): unknown shape, never validated, never typed as data.
  error?: unknown
}

export interface NexusErrorDetails {
  status?: HttpStatus
  method?: string
  path?: string
  statusText?: string
}

function nexusOperation(details: NexusErrorDetails) {
  return [details.method, details.path].filter(Boolean).join(' ') || undefined
}

function nexusContext(details: NexusErrorDetails) {
  return { status: details.status, method: details.method, path: details.path, statusText: details.statusText }
}

// Small domain errors whose base IS the rendered HTTP code: upstream failures
// are never client errors of the console, so they surface as 502, except a
// missing entity (404) and an already-exists collision (409).
export class NexusRequestError extends BadGatewayException {
  readonly operation?: string
  readonly context?: Record<string, unknown>

  constructor(message: string, details: NexusErrorDetails = {}) {
    super(message)
    this.name = 'NexusRequestError'
    this.operation = nexusOperation(details)
    this.context = nexusContext(details)
  }
}

export class NexusParseError extends BadGatewayException {
  readonly operation?: string
  readonly context?: Record<string, unknown>

  constructor(message: string, details: NexusErrorDetails = {}) {
    super(message)
    this.name = 'NexusParseError'
    this.operation = nexusOperation(details)
    this.context = nexusContext(details)
  }
}

export class NexusNotFoundError extends NotFoundException {
  readonly operation?: string
  readonly context?: Record<string, unknown>

  constructor(message: string, details: NexusErrorDetails = {}) {
    super(message)
    this.name = 'NexusNotFoundError'
    this.operation = nexusOperation(details)
    this.context = nexusContext(details)
  }
}

export class NexusConflictError extends ConflictException {
  readonly operation?: string
  readonly context?: Record<string, unknown>

  constructor(message: string, details: NexusErrorDetails = {}) {
    super(message)
    this.name = 'NexusConflictError'
    this.operation = nexusOperation(details)
    this.context = nexusContext(details)
  }
}

// Closed set of nexus error variants; exhaustive handling sites use assertNever.
export type NexusError = NexusRequestError | NexusParseError | NexusNotFoundError | NexusConflictError

// Picks the domain class whose base renders the upstream HTTP code.
function nexusHttpError(message: string, details: NexusErrorDetails): NexusError {
  if (details.status === HttpStatus.NOT_FOUND) return new NexusNotFoundError(message, details)
  if (details.status === HttpStatus.CONFLICT) return new NexusConflictError(message, details)
  return new NexusRequestError(message, details)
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
      throw nexusHttpError(`Request failed: ${method} ${path} responded ${result.status} ${response.statusText}`, {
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
      throw nexusHttpError(`Request failed: ${method} ${path} responded ${response.status} ${response.statusText}`, {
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
      throw new NexusRequestError(error instanceof Error ? error.message : String(error), { method, path })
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
  let body: unknown
  if (contentTypeJson) {
    try {
      body = await response.json()
    } catch {
      // A truncated body with a JSON content-type must surface as a contract
      // violation, not as a bare SyntaxError outside the ParseError contract.
      throw new NexusParseError('Nexus returned an unreadable JSON body', {
        status: response.status,
        method: context.method,
        path: context.path,
      })
    }
  } else {
    body = await response.text()
  }
  // Error bodies follow a different shape than the success schema: they are
  // carried raw on `error` (unknown, never validated) and never typed as data.
  if (response.status >= 400) return { status: response.status, data: null, error: body }
  // A 204 no-content is already covered above; any other non-JSON success
  // body is malformed (e.g. an empty 200) and must fail loudly instead of
  // being read as an empty list downstream.
  if (!contentTypeJson) {
    throw new NexusParseError('Nexus returned a non-JSON success body', {
      status: response.status,
      method: context.method,
      path: context.path,
    })
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new NexusParseError('Nexus response failed schema validation', {
      method: context.method,
      path: context.path,
      status: response.status,
      statusText: response.statusText,
    })
  }
  return { status: response.status, data: parsed.data }
}
