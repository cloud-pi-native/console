import { z } from 'zod'
import { CoerceDateToStringSchema } from './_utils.js'

export const serviceChainStateEnum = ['opened', 'pending', 'success', 'failed'] as const
export const ServiceChainStateZodEnum = z.enum(serviceChainStateEnum)
export type ServiceChainState = z.infer<typeof ServiceChainStateZodEnum>

export const serviceChainNetworkEnum = ['RIE', 'INTERNET'] as const
export const ServiceChainNetworkZodEnum = z.enum(serviceChainNetworkEnum)
export type ServiceChainNetwork = z.infer<typeof ServiceChainNetworkZodEnum>

export const serviceChainLocationEnum = ['SIR', 'SIL'] as const
export const ServiceChainLocationZodEnum = z.enum(serviceChainLocationEnum)
export type ServiceChainLocation = z.infer<typeof ServiceChainLocationZodEnum>

export const serviceChainEnvironmentEnum = ['INT', 'PROD', 'BAS'] as const
export const ServiceChainEnvironmentZodEnum = z.enum(serviceChainEnvironmentEnum)
export type ServiceChainEnvironment = z.infer<
  typeof ServiceChainEnvironmentZodEnum
>

export const ServiceChainSchema = z.object({
  id: z.string().uuid()
    .describe('ID of the service chain.'),
  state: ServiceChainStateZodEnum
    .describe('State of the creation of the service chain.'),
  commonName:
    // @TODO: Replace with z.hostname when upgraded to Zod v4
    z.string()
      .describe('Common name of the certificate, the host name the chain serves.'),
  pai: z.string()
    .describe('Name of the project (PAI) given when the chain was requested.'),
  network: ServiceChainNetworkZodEnum
    .describe('Network the chain exposes the service on.'),
  createdAt: CoerceDateToStringSchema
    .describe('Creation date.'),
  updatedAt: CoerceDateToStringSchema
    .describe('Date of the last update.'),
})
export type ServiceChain = z.infer<typeof ServiceChainSchema>

export const ServiceChainListSchema = z.array(ServiceChainSchema)
export type ServiceChainList = z.infer<typeof ServiceChainListSchema>

export const ServiceChainDetailsSchema = ServiceChainSchema.extend({
  validationId: z.string().uuid()
    .describe('ID used to validate the request.'),
  validatedBy: z.nullable(z.string().uuid())
    .describe('ID of the user who validated the request, null until then.'),
  ref: z.nullable(z.string().uuid())
    .describe('ID of the service chain this one shares its resources with, if any.'),
  location: ServiceChainLocationZodEnum
    .describe('Datacenter that hosts the chain.'),
  targetAddress: z.union([z.ipv4(), z.ipv6()])
    .describe('IP address the traffic is sent to.'),
  projectId: z.string().uuid()
    .describe('ID of the project linked to the chain.'),
  env: ServiceChainEnvironmentZodEnum
    .describe('Environment of the chain.'),
  subjectAlternativeName: z.array(
    // @TODO: Replace with z.hostname when upgraded to Zod v4
    z.string(),
  )
    .describe('Other host names of the certificate.'),
  redirect: z.boolean()
    .describe('Whether the traffic is redirected.'),
  antivirus: z.nullable(z.object({
    maxFileSize: z.number()
      .describe('Size above which a file is not scanned.'),
  }))
    .describe('Antivirus settings, null when it is disabled.'),
  websocket: z.boolean()
    .describe('Whether WebSocket connections are supported.'),
  ipWhiteList: z.array(z.union([z.cidrv4(), z.cidrv6()]))
    .describe('IP ranges allowed to use the chain, in CIDR notation.'),
  sslOutgoing: z.boolean()
    .describe('Whether the outgoing traffic uses TLS.'),
})
export type ServiceChainDetails = z.infer<typeof ServiceChainDetailsSchema>

// JSON as String validation through Zod. Instead of adding yet-another-dependency,
// I merely copied the code as-is.
// Many thanks to JacobWeisenburger/zod_utilz !
//
// Usage: use stringToJSON() as you would use z.string() to validate strings that must
// contain JSON stringified content
const literalSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
])
type Literal = z.infer<typeof literalSchema>
type Json = Literal | { [ key: string ]: Json } | Json[]
const jsonSchema: z.ZodType<Json> = z.lazy(() =>
  z.union([
    literalSchema,
    z.array(jsonSchema),
    z.record(z.string(), jsonSchema),
  ]),
).meta({ id: 'JsonValue', description: 'Any JSON value.' })
export const json = () => jsonSchema

export const serviceChainFlowStateEnum = ['opened', 'pending', 'success', 'failed'] as const
export const ServiceChainFlowStateZodEnum = z.enum(serviceChainFlowStateEnum)
export type ServiceChainFlowState = z.infer<typeof ServiceChainFlowStateZodEnum>

export const ServiceChainFlowDetailsSchema = z.object({
  state: ServiceChainFlowStateZodEnum
    .describe('State of the step.'),
  input: json(),
  output: json(),
  updatedAt: CoerceDateToStringSchema
    .describe('Date of the last update.'),
})
export type ServiceChainFlowDetails = z.infer<typeof ServiceChainFlowDetailsSchema>

export const ServiceChainFlowsSchema = z.object({
  reserve_ip: ServiceChainFlowDetailsSchema
    .describe('Reservation of the IP address.'),
  create_cert: z.nullable(ServiceChainFlowDetailsSchema)
    .describe('Creation of the certificate, null when there is none to create.'),
  call_exec: ServiceChainFlowDetailsSchema
    .describe('Execution of the request.'),
  activate_ip: ServiceChainFlowDetailsSchema
    .describe('Activation of the IP address.'),
  dns_request: ServiceChainFlowDetailsSchema
    .describe('Request of the DNS record.'),
})
// Flows is on object, so always used in plural sense
export type ServiceChainFlows = z.infer<typeof ServiceChainFlowsSchema>
