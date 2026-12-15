import { z } from 'zod'
import { uuidSchema } from '@/lib/validations/product.schema'

export const ADJUSTMENT_ACTIONS = [
  'ManualIncrease',
  'ManualDecrease',
  'MarkedDamaged',
  'RestoredFromDamaged',
  'MarkedUnderRepair',
  'RestoredFromRepair',
] as const

export const listInventoryQuerySchema = z.object({
  product_id: uuidSchema.optional(),
  search: z.string().trim().max(150).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export const listMovementsQuerySchema = z.object({
  product_variant_id: uuidSchema.optional(),
  movement_type: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})

export const adjustInventorySchema = z
  .object({
    stock_layer_id: uuidSchema,
    action: z.enum(ADJUSTMENT_ACTIONS),
    quantity: z.number().int().min(1, 'Quantity must be at least 1'),
    reason: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.action === 'ManualDecrease' &&
      (!data.reason || data.reason.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A reason is required for manual stock reductions',
      })
    }
  })

export type ListInventoryQuery = z.infer<typeof listInventoryQuerySchema>
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>
export type AdjustInventoryInput = z.infer<typeof adjustInventorySchema>
