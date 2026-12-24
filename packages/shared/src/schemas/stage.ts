import { z } from 'zod'

export const StageSchema = z.object({
  id: z.string()
    .uuid()
    .describe('ID of the stage.'),
  name: z.string()
    .regex(/^[a-z0-9]+$/i)
    .min(2, { message: 'must be at least 2 character long' })
    .max(20, { message: 'must not exceed 20 characters' })
    .describe('Name of the stage, unique in the console.'),
  clusterIds: z.string().uuid().array()
    .describe('IDs of the clusters the stage can use.'),
})

export const CreateStageBodySchema = StageSchema.omit({ id: true }).partial({ clusterIds: true })

export const UpdateStageBodySchema = StageSchema.pick({ clusterIds: true, name: true })

export const StageAssociatedEnvironmentsSchema = z.array(z.object({
  project: z.string()
    .describe('Name of the project the environment belongs to.'),
  name: z.string()
    .describe('Name of the environment.'),
  cluster: z.string()
    .describe('Name of the cluster the environment is deployed on.'),
  owner: z.string().optional()
    .describe('Email address of the project owner.'),
}))

export type Stage = z.infer<typeof StageSchema>
export type CreateStageBody = z.infer<typeof CreateStageBodySchema>
export type UpdateStageBody = z.infer<typeof UpdateStageBodySchema>
export type StageAssociatedEnvironments = z.infer<typeof StageAssociatedEnvironmentsSchema>
