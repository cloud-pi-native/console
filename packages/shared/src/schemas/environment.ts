import type Zod from 'zod'
import { z } from 'zod'
import { longestEnvironmentName } from '../utils/const.js'
import { AtDatesToStringExtend } from './_utils.js'

export const EnvironmentSchema = z.object({
  id: z.string()
    .uuid(),
  name: z.string()
    .regex(/^[a-z0-9]+$/)
    .min(2)
    .max(longestEnvironmentName),
  projectId: z.string()
    .uuid(),
  stageId: z.string().uuid(),
  clusterId: z.string()
    .uuid(),
  cpu: z.coerce.number().gte(0),
  gpu: z.coerce.number().gte(0),
  memory: z.coerce.number().gte(0),
  autosync: z.boolean(),
}).extend(AtDatesToStringExtend)

export const EnvironmentWithDeploymentsCountSchema = EnvironmentSchema.extend({
  deploymentsCount: z.number().int().gte(0),
})

// `.gte(0)` alone lets JSON `1e999` coerce to Infinity, which Postgres `real` stores
// and then poisons every quota sum; a finite check belongs to the wire shape.
const finiteResourcesMessage = 'Les ressources CPU, GPU et mémoire doivent être des nombres finis.'

function hasFiniteResources({ cpu, gpu, memory }: { cpu?: number, gpu?: number, memory?: number }): boolean {
  return [cpu, gpu, memory].every(value => value === undefined || Number.isFinite(value))
}

export const CreateEnvironmentSchema = EnvironmentSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  projectId: true,
}).refine(hasFiniteResources, { message: finiteResourcesMessage })

export const UpdateEnvironmentSchema = EnvironmentSchema.pick({
  cpu: true,
  gpu: true,
  memory: true,
  autosync: true,
}).refine(hasFiniteResources, { message: finiteResourcesMessage })

export type Environment = Zod.infer<typeof EnvironmentSchema>
export type EnvironmentWithDeploymentsCount = Zod.infer<typeof EnvironmentWithDeploymentsCountSchema>
export type CreateEnvironment = Zod.infer<typeof CreateEnvironmentSchema>
export type UpdateEnvironment = Zod.infer<typeof UpdateEnvironmentSchema>
