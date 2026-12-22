import { BadGatewayException, ConflictException, NotFoundException } from '@nestjs/common'

export class GitlabGroupNotFoundError extends NotFoundException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabMirrorRepoNotFoundError extends NotFoundException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabTargetRepoNotFoundError extends NotFoundException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabProjectNotFoundError extends NotFoundException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabUserNotFoundError extends NotFoundException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabUsernameConflictError extends ConflictException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabProjectRootConfigError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabRepoPathError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabMirrorConfigError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export class GitlabInvalidMirrorError extends BadGatewayException {
  readonly operation?: string
  constructor(message: string, operation?: string) {
    super(message)
    this.operation = operation
  }
}

export type GitlabError
  = | GitlabGroupNotFoundError
    | GitlabMirrorRepoNotFoundError
    | GitlabTargetRepoNotFoundError
    | GitlabProjectNotFoundError
    | GitlabUserNotFoundError
    | GitlabUsernameConflictError
    | GitlabProjectRootConfigError
    | GitlabRepoPathError
    | GitlabMirrorConfigError
    | GitlabInvalidMirrorError
