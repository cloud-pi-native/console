export function assertNever(value: never): never {
  throw new Error(`Unhandled error variant: ${String(value)}`)
}
