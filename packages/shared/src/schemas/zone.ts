import { z } from 'zod'

export const ZoneSchema = z.object({
  id: z.string()
    .uuid(),
  slug: z.string()
    .min(1)
    .max(10)
    .regex(/^[a-z0-9-]+$/),
  label: z.string()
    .min(1)
    .max(50),
  argocdUrl: z.string()
    .min(5, { message: 'Longueur minimum 5 caractères' })
    .url({ message: 'Url invalide' }),
  description: z.string()
    .max(200)
    .optional()
    .nullable()
    .transform(value => value ?? '')
    .pipe(z.string()),
})

export const UpdateZoneBodySchema = ZoneSchema.omit({ id: true, slug: true })

export const CreateZoneBodySchema = ZoneSchema
  .omit({ id: true })
  .extend({ clusterIds: z.uuid().array().optional() })

export type Zone = z.infer<typeof ZoneSchema>
export type CreateZoneBody = z.infer<typeof CreateZoneBodySchema>
export type UpdateZoneBody = z.infer<typeof UpdateZoneBodySchema>
