import { z } from 'zod'
import { uuidSchema } from '@/lib/validations/product.schema'

export const COST_TYPES = [
  'Fabric',
  'Manufacturer',
  'Printing',
  'Embroidery',
  'Packaging',
] as const

export const EXPENSE_TYPES = ['Advertising', 'Photography', 'Other'] as const

export const BATCH_STATUSES = ['Draft', 'Confirmed', 'Closed'] as const

export const listStockBatchesQuerySchema = z.object({
  product_id: uuidSchema.optional(),
  status: z.enum(BATCH_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const batchItemInputSchema = z.object({
  product_variant_id: uuidSchema,
  quantity: z.number().int().min(1, 'Quantity must be at least 1'),
})

export const batchCostInputSchema = z.object({
  cost_type: z.enum(COST_TYPES),
  amount: z.number().finite().min(0, 'Cost amount cannot be negative'),
  change_reason: z.string().trim().max(500).optional(),
})

export const batchExpenseInputSchema = z.object({
  expense_type: z.enum(EXPENSE_TYPES),
  description: z.string().trim().max(500).nullable().optional(),
  amount: z.number().finite().min(0, 'Expense amount cannot be negative'),
  change_reason: z.string().trim().max(500).optional(),
})

export const createStockBatchSchema = z
  .object({
    product_id: uuidSchema,
    batch_number: z
      .string()
      .trim()
      .min(1, 'Batch number is required')
      .max(50, 'Batch number must be at most 50 characters'),
    production_date: z.string().trim().nullable().optional(),
    received_date: z.string().trim().nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    items: z
      .array(batchItemInputSchema)
      .min(1, 'At least one variant item is required'),
    costs: z.array(batchCostInputSchema).optional(),
    expenses: z.array(batchExpenseInputSchema).optional(),
  })
  .superRefine((data, ctx) => {
    const seenVariants = new Set<string>()
    data.items.forEach((item, index) => {
      if (seenVariants.has(item.product_variant_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'product_variant_id'],
          message: 'Duplicate product variant in batch items',
        })
      }
      seenVariants.add(item.product_variant_id)
    })
  })

export const updateStockBatchSchema = z
  .object({
    batch_number: z.string().trim().min(1).max(50).optional(),
    production_date: z.string().trim().nullable().optional(),
    received_date: z.string().trim().nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    status: z.enum(['Closed']).optional(),
  })
  .refine(
    (data) =>
      data.batch_number !== undefined ||
      data.production_date !== undefined ||
      data.received_date !== undefined ||
      data.notes !== undefined ||
      data.status !== undefined,
    { message: 'At least one field must be provided for update' }
  )

export const replaceBatchItemsSchema = z
  .object({
    items: z
      .array(batchItemInputSchema)
      .min(1, 'At least one variant item is required'),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>()
    data.items.forEach((item, idx) => {
      if (seen.has(item.product_variant_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', idx, 'product_variant_id'],
          message: 'Duplicate product variant in batch items',
        })
      }
      seen.add(item.product_variant_id)
    })
  })

export type ListStockBatchesQuery = z.infer<typeof listStockBatchesQuerySchema>
export type CreateStockBatchInput = z.infer<typeof createStockBatchSchema>
export type UpdateStockBatchInput = z.infer<typeof updateStockBatchSchema>
export type BatchCostInput = z.infer<typeof batchCostInputSchema>
export type BatchExpenseInput = z.infer<typeof batchExpenseInputSchema>
