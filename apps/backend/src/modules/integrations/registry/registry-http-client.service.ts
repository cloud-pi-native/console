import type { ConfigType } from '@nestjs/config'
import { BadGatewayException, ConflictException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common'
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
}

export interface RegistryUpstreamDetails {
  status?: HttpStatus
  method?: string
  path?: string
  statusText?: string
}

export class RegistryUpstreamError extends BadGatewayException {
  readonly operation?: string
  readonly context: RegistryUpstreamDetails

  constructor(message: string, details: RegistryUpstreamDetails = {}) {
    super(message)
    this.operation = details.method !== undefined && details.path !== undefined ? `${details.method} ${details.path}` : undefined
    this.context = { ...details }
  }
}

export class RegistryRobotAlreadyExistsError extends ConflictException {
  readonly robotName: string

  constructor(robotName: string) {
    super(`Harbor robot already exists (${robotName})`)
    this.robotName = robotName
  }
}

export class RegistryProjectNotFoundError extends NotFoundException {
  readonly context: Record<string, unknown>

  constructor(message: string, context: Record<string, unknown> = {}) {
    super(message)
    this.context = context
  }
}

export type RegistryError = RegistryUpstreamError | RegistryRobotAlreadyExistsError | RegistryProjectNotFoundError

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

  async fetch<T = unknown>(
    path: string,
    options: RegistryFetchOptions = {},
  ): Promise<RegistryResponse<T>> {
    const span = trace.getActiveSpan()
    const method = options.method ?? 'GET'
    span?.setAttribute('registry.method', method)
    span?.setAttribute('registry.path', path)

    const request = this.createRequest(path, method, options)
    const response = await fetch(request).catch((error) => {
      throw new RegistryUpstreamError(
        error instanceof Error ? error.message : String(error),
        { method, path },
      )
    })
    span?.setAttribute('registry.http.status', response.status)
    return await handleResponse<T>(response)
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

async function handleResponse<T>(response: Response): Promise<RegistryResponse<T>> {
  if (response.status === HttpStatus.NO_CONTENT) return { status: response.status, data: null }
  const contentType = response.headers.get('content-type') ?? ''
  const parsed = contentType.includes('application/json')
    ? await response.json()
    : await response.text()
  return { status: response.status, data: parsed as T }
}
