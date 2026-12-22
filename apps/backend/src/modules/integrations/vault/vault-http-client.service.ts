import type { ConfigType } from '@nestjs/config'
import { BadGatewayException, HttpStatus, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { trace } from '@opentelemetry/api'
import z from 'zod'
import { vaultConfigFactory } from '../../../config/vault.config'
import { StartActiveSpan } from '../../infrastructure/telemetry/telemetry.decorator'

export interface VaultFetchOptions {
  method?: string
  body?: unknown
}

export type VaultErrorKind
  = | 'NotConfigured'
    | 'NotFound'
    | 'HttpError'
    | 'InvalidResponse'
    | 'ParseError'
    | 'Unexpected'

export interface VaultErrorContext {
  method?: string
  path?: string
  statusText?: string
  reasons?: string[]
}

export class VaultSecretNotFoundError extends NotFoundException {
  readonly kind = 'NotFound' as const
  readonly method?: string
  readonly path?: string
  readonly statusText?: string
  readonly reasons?: string[]

  constructor(message: string, details: VaultErrorContext = {}) {
    super(message)
    this.method = details.method
    this.path = details.path
    this.statusText = details.statusText
    this.reasons = details.reasons
  }
}

export class VaultUnavailableError extends ServiceUnavailableException {
  readonly kind = 'HttpError' as const
  readonly method?: string
  readonly path?: string
  readonly statusText?: string
  readonly reasons?: string[]

  constructor(message: string, details: VaultErrorContext = {}) {
    super(message)
    this.method = details.method
    this.path = details.path
    this.statusText = details.statusText
    this.reasons = details.reasons
  }
}

export class VaultRequestError extends BadGatewayException {
  readonly kind: VaultErrorKind
  readonly method?: string
  readonly path?: string
  readonly statusText?: string
  readonly reasons?: string[]
  private readonly upstreamStatus: HttpStatus

  constructor(kind: VaultErrorKind, message: string, details: VaultErrorContext & { status?: HttpStatus } = {}) {
    super(message)
    this.upstreamStatus = details.status ?? HttpStatus.BAD_GATEWAY
    // keep the Nest-internal status readable in sync with getStatus()
    ;(this as unknown as { status: number }).status = this.upstreamStatus
    this.kind = kind
    this.method = details.method
    this.path = details.path
    this.statusText = details.statusText
    this.reasons = details.reasons
  }

  override getStatus(): number {
    return this.upstreamStatus
  }
}

export type VaultError = VaultSecretNotFoundError | VaultUnavailableError | VaultRequestError

@Injectable()
export class VaultHttpClientService {
  private readonly logger = new Logger(VaultHttpClientService.name)

  constructor(
    @Inject(vaultConfigFactory.KEY) private readonly vaultConfig: ConfigType<typeof vaultConfigFactory>,
  ) {}

  @StartActiveSpan()
  async fetch<T = any>(
    path: string,
    options: VaultFetchOptions = {},
  ): Promise<T | null> {
    const span = trace.getActiveSpan()
    const method = options.method ?? 'GET'
    span?.setAttribute('vault.method', method)
    span?.setAttribute('vault.path', path)

    this.logger.verbose(`Starting Vault request: ${method} ${path}`)
    this.logger.debug(`Vault request: ${method} ${path}`)
    const request = this.createRequest(path, method, options.body)
    const response = await fetch(request).catch((error) => {
      if (error instanceof Error) {
        this.logger.error(`Vault request failed: ${method} ${path}: ${error.message}`, error.stack)
      } else {
        this.logger.error(`Vault request failed: ${method} ${path}: ${String(error)}`)
      }
      throw new VaultRequestError(
        'Unexpected',
        error instanceof Error ? error.message : String(error),
        { method, path },
      )
    })
    span?.setAttribute('vault.http.status', response.status)
    this.logger.debug(`Vault response: ${method} ${path} status=${response.status}`)

    const parsed = await this.handleResponse<T>(response, method, path)
    this.logger.verbose(`Completed Vault request: ${method} ${path} status=${response.status} outcome=${parsed === null ? 'no-content' : 'ok'}`)
    return parsed
  }

  private get apiBaseUrl() {
    return new URL('v1/', this.vaultConfig.internalUrl ?? this.vaultConfig.url).toString()
  }

  private createRequest(path: string, method: string, body?: unknown): Request {
    const url = new URL(path, this.apiBaseUrl).toString()
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Vault-Token': this.vaultConfig.token,
    }

    return new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  }

  private async handleResponse<T>(response: Response, method: string, path: string): Promise<T | null> {
    if (response.status === HttpStatus.NO_CONTENT) return null

    if (!response.ok) {
      await this.throwForStatus(response, method, path)
    }

    return JSON.parse(await response.text())
  }

  private async throwForStatus(response: Response, method: string, path: string): Promise<never> {
    const responseBody = await response.json()
    const vaultErrorBody = z.object({ errors: z.array(z.string()) }).safeParse(responseBody)
    const reasons = vaultErrorBody.success ? vaultErrorBody.data.errors : undefined
    const reasonsPart = reasons?.length ? ` reasons=${reasons.join('; ')}` : ''
    this.logger.warn(`Vault request returned error: ${method} ${path} status=${response.status} statusText=${response.statusText}${reasonsPart}`)

    if (response.status === HttpStatus.NOT_FOUND) {
      throw new VaultSecretNotFoundError('Not Found', {
        method,
        path,
        statusText: response.statusText,
        reasons,
      })
    }

    if (response.status === HttpStatus.SERVICE_UNAVAILABLE) {
      throw new VaultUnavailableError('Request failed', {
        method,
        path,
        statusText: response.statusText,
        reasons,
      })
    }

    throw new VaultRequestError('HttpError', 'Request failed', {
      status: response.status,
      method,
      path,
      statusText: response.statusText,
      reasons,
    })
  }
}
