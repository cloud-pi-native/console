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
  id: z.string().uuid(),
  state: ServiceChainStateZodEnum,
  commonName:
    // @TODO: Replace with z.hostname when upgraded to Zod v4
    z.string(),
  pai: z.string(),
  network: ServiceChainNetworkZodEnum,
  createdAt: CoerceDateToStringSchema,
  updatedAt: CoerceDateToStringSchema,
})
export type ServiceChain = z.infer<typeof ServiceChainSchema>

export const ServiceChainListSchema = z.array(ServiceChainSchema)
export type ServiceChainList = z.infer<typeof ServiceChainListSchema>

export const ServiceChainDetailsSchema = ServiceChainSchema.extend({
  validationId: z.string().uuid(),
  validatedBy: z.nullable(z.string().uuid()),
  ref: z.nullable(z.string().uuid()),
  location: ServiceChainLocationZodEnum,
  targetAddress: z.union([z.ipv4(), z.ipv6()]),
  projectId: z.string().uuid(),
  env: ServiceChainEnvironmentZodEnum,
  subjectAlternativeName: z.array(
    // @TODO: Replace with z.hostname when upgraded to Zod v4
    z.string(),
  ),
  redirect: z.boolean(),
  antivirus: z.nullable(z.object({
    maxFileSize: z.number(),
  })),
  websocket: z.boolean(),
  ipWhiteList: z.array(z.union([z.cidrv4(), z.cidrv6()])),
  sslOutgoing: z.boolean(),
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
).meta({ id: 'JsonValue' })
export const json = () => jsonSchema

export const serviceChainFlowStateEnum = ['opened', 'pending', 'success', 'failed'] as const
export const ServiceChainFlowStateZodEnum = z.enum(serviceChainFlowStateEnum)
export type ServiceChainFlowState = z.infer<typeof ServiceChainFlowStateZodEnum>

export const ServiceChainFlowDetailsSchema = z.object({
  state: ServiceChainFlowStateZodEnum,
  input: json(),
  output: json(),
  updatedAt: CoerceDateToStringSchema,
})
export type ServiceChainFlowDetails = z.infer<typeof ServiceChainFlowDetailsSchema>

export const ServiceChainFlowsSchema = z.object({
  reserve_ip: ServiceChainFlowDetailsSchema,
  create_cert: z.nullable(ServiceChainFlowDetailsSchema),
  call_exec: ServiceChainFlowDetailsSchema,
  activate_ip: ServiceChainFlowDetailsSchema,
  dns_request: ServiceChainFlowDetailsSchema,
})
// Flows is on object, so always used in plural sense
export type ServiceChainFlows = z.infer<typeof ServiceChainFlowsSchema>
