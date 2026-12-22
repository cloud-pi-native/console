import { generateOpenApi } from '@ts-rest/open-api'
import { getContract } from './api-client.js'
import { tokenHeaderName } from './utils/const.js'

export interface OpenApiOptions {
  version: string
  title?: string
  description?: string
}

export async function getOpenApiDocument({ version, title = 'Console Cloud π Native', description = 'API de la Console Cloud π Native' }: OpenApiOptions) {
  const document = generateOpenApi(await getContract(), { info: { title, version, description } }, { setOperationId: true })

  const tags = new Set<string>()
  for (const [path, methods] of Object.entries(document.paths)) {
    const tag = path.split('/')[3] ?? 'console'
    tags.add(tag)
    for (const method of Object.keys(methods)) {
      document.paths[path][method].tags = [tag]
    }
  }
  document.tags = [...tags].sort().map(name => ({ name }))

  document.components ??= { schemas: {} }
  document.components.securitySchemes = {
    dsoToken: { type: 'apiKey', in: 'header', name: tokenHeaderName, description: 'Jeton d\'API console' },
  }
  document.security = [{ dsoToken: [] }]

  return document
}
