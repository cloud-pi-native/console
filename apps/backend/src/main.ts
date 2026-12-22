import type { ConfigType } from '@nestjs/config'
import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import { createRequire } from 'node:module'
import { swaggerUiPath } from '@cpn-console/shared'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto'
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { NodeSDK, resources } from '@opentelemetry/sdk-node'
import { Logger } from 'nestjs-pino'
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici'
import { baseConfigFactory } from './config/base.config'
import { MainModule } from './main.module'

const SERVICE_NAME = 'console-pi-native-console'

const telemetry = new NodeSDK({
  traceExporter: new OTLPTraceExporter({}),
  metricReader: new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter(),
  }),
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-nestjs-core': { enabled: true },
      '@opentelemetry/instrumentation-pino': { enabled: true },
    }),
  ],
  resource: resources.resourceFromAttributes({
    'service.name': SERVICE_NAME,
  }),
})

async function bootstrap() {
  setGlobalDispatcher(new EnvHttpProxyAgent())

  telemetry.start()

  const app = await NestFactory.create<NestFastifyApplication>(MainModule, new FastifyAdapter(), {
    bufferLogs: true,
  })

  app.useLogger(app.get(Logger))
  app.flushLogs()
  app.enableShutdownHooks()
  app.getHttpAdapter().getInstance().addHook('onClose', async () => {
    await telemetry.shutdown()
  })

  const config = app.get<ConfigType<typeof baseConfigFactory>>(baseConfigFactory.KEY)

  // Setup swagger-ui route from the Nest controllers annotations
  const { version } = createRequire(__filename)('../../package.json') as { version: string }
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Console Cloud π Native')
    .setDescription('API de la Console Cloud π Native')
    .setVersion(version)
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-dso-token', description: 'Jeton d\'API console' }, 'dsoToken')
    .addSecurityRequirements('dsoToken')
    .build()
  const documentFactory = () => SwaggerModule.createDocument(app, swaggerConfig)
  SwaggerModule.setup(swaggerUiPath, app, documentFactory)

  await app.listen(config.serverPort, config.serverHost)

  const serverUrl = await app.getUrl()
  const logger = app.get(Logger)
  logger.log(`NestJS server running on: ${serverUrl}`)
}

void bootstrap()
