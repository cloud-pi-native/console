import type { ConfigType } from '@nestjs/config'
import { BadGatewayException, HttpStatus, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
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

// Layering: HTTP code ← Nest exception ← domain error ← source.
export type SonarqubeUpstreamErrorKind = 'ClientError' | 'ServerError' | 'Unexpected'

// Source: missing integration config → 503 ← ServiceUnavailableException.
export class SonarqubeNotConfiguredError extends ServiceUnavailableException {
  readonly kind = 'NotConfigured' as const
}

// Source: SonarQube API (client/server errors and network failures) → 502 ← BadGatewayException.
export class SonarqubeUpstreamError extends BadGatewayException {
  readonly kind: SonarqubeUpstreamErrorKind
  // BadGatewayException owns `status` (the rendered 502), so the upstream one rides as upstreamStatus.
  readonly upstreamStatus?: HttpStatus
  readonly method?: string
  readonly path?: string
  readonly operation?: string

  constructor(
    kind: SonarqubeUpstreamErrorKind,
    message: string,
    details: { status?: HttpStatus, method?: string, path?: string } = {},
  ) {
    super(message)
    this.kind = kind
    this.upstreamStatus = details.status
    this.method = details.method
    this.path = details.path
    this.operation = [details.method, details.path].filter(Boolean).join(' ') || undefined
  }
}

// The closed set of SonarQube errors: every variant renders through its Nest exception.
export type SonarqubeError = SonarqubeNotConfiguredError | SonarqubeUpstreamError

export function isSonarqubeError(error: unknown): error is SonarqubeError {
  return error instanceof SonarqubeNotConfiguredError || error instanceof SonarqubeUpstreamError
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

  async fetch<T = unknown>(path: string, options: SonarqubeFetchOptions = {}): Promise<SonarqubeResponse<T>> {
    const span = trace.getActiveSpan()
    const method = (options.method ?? 'GET').toUpperCase()
    span?.setAttribute('sonarqube.method', method)
    span?.setAttribute('sonarqube.path', path)

    const request = this.createRequest(path, method, options)
    const response = await fetch(request).catch((error) => {
      throw new SonarqubeUpstreamError('Unexpected', error instanceof Error ? error.message : String(error), { method, path })
    })

    span?.setAttribute('sonarqube.http.status', response.status)
    const result = await handleResponse<T>(response)
    if (response.status >= 400) {
      const kind = response.status >= 500 ? 'ServerError' : 'ClientError'
      throw new SonarqubeUpstreamError(kind, formatErrorMessage(response.status, result.data), { status: response.status, method, path })
    }
    return result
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

async function handleResponse<T>(response: Response): Promise<SonarqubeResponse<T>> {
  if (response.status === HttpStatus.NO_CONTENT) return { status: response.status, data: null }
  const contentType = response.headers.get('content-type') ?? ''
  const parsed = contentType.includes('application/json')
    ? await response.json()
    : await response.text()
  return { status: response.status, data: parsed as T }
}
