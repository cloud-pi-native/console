import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
// eslint-disable-next-line antfu/no-import-dist -- consumes the contract build produced by the lint:openapi script
import { getOpenApiDocument } from '../packages/shared/dist/openapi.js'

const require = createRequire(import.meta.url)
const { version } = require('../package.json')

const document = await getOpenApiDocument({ version })
writeFileSync(new URL('../swagger.json', import.meta.url), `${JSON.stringify(document, null, 2)}\n`)
console.log(`swagger.json generated: ${Object.keys(document.paths).length} paths, version ${version}`)
