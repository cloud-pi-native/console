import type { FastifyInstance, RouteOptions } from 'fastify'
import { Inject, Injectable } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'

/** Knows the methods of every path, which Fastify does not tell when no route matches. */
@Injectable()
export class AllowedMethodsService {
  private readonly methodsByPath = new Map<string, Set<string>>()

  // Nest registers the routes after both the providers and the adapter are ready
  constructor(@Inject(HttpAdapterHost) adapterHost: HttpAdapterHost) {
    adapterHost.init$.subscribe(() => {
      adapterHost.httpAdapter.getInstance<FastifyInstance>().addHook('onRoute', route => this.add(route))
    })
  }

  private add({ url, method }: Pick<RouteOptions, 'url' | 'method'>): void {
    const methods = this.methodsByPath.get(url) ?? new Set()
    for (const name of [method].flat()) methods.add(name)
    this.methodsByPath.set(url, methods)
  }

  list(url: string): string[] {
    const [path] = url.split('?')
    const methods = [...this.methodsByPath].filter(([pattern]) => matches(pattern, path)).flatMap(([, methods]) => [...methods])
    return [...new Set(methods)].sort()
  }
}

function matches(pattern: string, path: string): boolean {
  const expected = pattern.split('/')
  const actual = path.split('/')
  return expected.length === actual.length
    && expected.every((segment, index) => segment === actual[index] || (segment.startsWith(':') && actual[index] !== ''))
}
