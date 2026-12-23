import { z } from 'zod'

export const StageSchema = z.object({
  id: z.string()
    .uuid(),
  name: z.string()
    .regex(/^[a-z0-9]+$/i)
    .min(2, { message: 'must be at least 2 character long' })
    .max(20, { message: 'must not exceed 20 characters' }),
  clusterIds: z.string().uuid().array(),
})

export const CreateStageBodySchema = StageSchema.omit({ id: true }).partial({ clusterIds: true })

export const UpdateStageBodySchema = StageSchema.pick({ clusterIds: true, name: true })

export const StageAssociatedEnvironmentsSchema = z.array(z.object({
  project: z.string(),
  name: z.string(),
  cluster: z.string(),
  owner: z.string().optional(),
}))

export type Stage = z.infer<typeof StageSchema>
export type CreateStageBody = z.infer<typeof CreateStageBodySchema>
export type UpdateStageBody = z.infer<typeof UpdateStageBodySchema>
export type StageAssociatedEnvironments = z.infer<typeof StageAssociatedEnvironmentsSchema>
