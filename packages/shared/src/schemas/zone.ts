import { z } from 'zod'

export const ZoneSchema = z.object({
  id: z.string()
    .uuid()
    .describe('ID of the zone.'),
  slug: z.string()
    .min(1)
    .max(10)
    .regex(/^[a-z0-9-]+$/)
    .describe('Technical name of the zone, unique in the console.'),
  label: z.string()
    .min(1)
    .max(50)
    .describe('Display name of the zone.'),
  argocdUrl: z.string()
    .min(5, { message: 'Longueur minimum 5 caractères' })
    .url({ message: 'Url invalide' })
    .describe('URL of the Argo CD instance of the zone.'),
  description: z.string()
    .max(200)
    .optional()
    .nullable()
    .transform(value => value ?? '')
    .pipe(z.string())
    .describe('Free text shown to the users of the console.'),
})

export const UpdateZoneBodySchema = ZoneSchema.omit({ id: true, slug: true })

export const CreateZoneBodySchema = ZoneSchema
  .omit({ id: true })
  .extend({ clusterIds: z.uuid().array().optional().describe('IDs of the clusters to attach to the zone.') })

export type Zone = z.infer<typeof ZoneSchema>
export type CreateZoneBody = z.infer<typeof CreateZoneBodySchema>
export type UpdateZoneBody = z.infer<typeof UpdateZoneBodySchema>
