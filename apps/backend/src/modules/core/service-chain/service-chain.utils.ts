import type { Response } from 'undici'
import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common'
import { ExternalServiceError } from '../../infrastructure/errors/external-service.error'

export class OpenCdsClientError extends ExternalServiceError {
  constructor(
    public readonly status: HttpStatus,
    public readonly statusText: string,
    public readonly body?: string,
  ) {
    super(`OpenCDS request failed with ${status} ${statusText}`)
    this.name = 'OpenCdsClientError'
  }
}

export async function throwIfNotOk<T extends Response>(response: T): Promise<void> {
  if (!response.ok) {
    const body = await response.text()
    throw new OpenCdsClientError(response.status, response.statusText, body)
  }
}

/** Passes on the refusals of OpenCDS that are about the service chain the caller asked for. */
export function throwServiceChainError(error: unknown): never {
  if (error instanceof OpenCdsClientError) {
    if (error.status === HttpStatus.NOT_FOUND) {
      throw new NotFoundException('Chaîne de service introuvable')
    }
    if (error.status === HttpStatus.TOO_MANY_REQUESTS) {
      throw new HttpException('Cette opération a déjà été effectuée', HttpStatus.TOO_MANY_REQUESTS)
    }
  }
  throw error
}
