import { BadGatewayException, ConflictException, NotFoundException } from '@nestjs/common'

export class KeycloakGroupNotFoundError extends NotFoundException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class KeycloakGroupCollisionError extends ConflictException {
  readonly operation?: string
  constructor(message: string, operation?: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.operation = operation
  }
}

export class KeycloakGroupPathInvalidError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class KeycloakRoleGroupInvalidError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class KeycloakGroupReconcileError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class KeycloakRoleTypeInvalidError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class KeycloakAuthConfigError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export type KeycloakError
  = | KeycloakGroupNotFoundError
    | KeycloakGroupCollisionError
    | KeycloakGroupPathInvalidError
    | KeycloakRoleGroupInvalidError
    | KeycloakGroupReconcileError
    | KeycloakRoleTypeInvalidError
    | KeycloakAuthConfigError
