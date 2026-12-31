import { z } from 'zod'

export const salesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['delivered', 'returned', 'paid', 'unpaid']).optional(),
  type: z.enum(['shopify', 'bosta', 'direct']).optional(),
  date_from: z.string().date().optional(),
  date_to: z.string().date().optional(),
}).refine((query) => !query.date_from || !query.date_to || query.date_from <= query.date_to, {
  message: 'End date must be on or after the start date',
  path: ['date_to'],
})
