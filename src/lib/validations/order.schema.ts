import { z } from 'zod'
import { uuidSchema } from '@/lib/validations/product.schema'
import { BOSTA_DELIVERY_TYPES } from '@/lib/validations/bosta.schema'

export const listOrdersQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  financial_status: z
    .enum(['unpaid', 'partially_paid', 'paid', 'refunded', 'partially_refunded'])
    .optional(),
  return_disposition_status: z
    .enum(['none', 'pending', 'resolved'])
    .optional(),
  state_value: z.string().trim().min(1).max(100).optional(),
  delivery_type: z.enum(BOSTA_DELIVERY_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(25),
})

export const updateOrderSchema = z
  .object({
    payment_gateway_type: z
      .enum(['instapay_full', 'instapay_deposit', 'cod_full'])
      .optional(),
    financial_status: z
      .enum([
        'unpaid',
        'partially_paid',
        'paid',
        'refunded',
        'partially_refunded',
      ])
      .optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (d) =>
      d.payment_gateway_type !== undefined ||
      d.financial_status !== undefined ||
      d.notes !== undefined,
    { message: 'At least one field must be provided' }
  )

export const assignOrderItemVariantSchema = z.object({
  variant_id: uuidSchema,
  quantity: z.number().int().min(1).optional(),
  deduct_stock: z.boolean().optional(),
})

export const resolveReturnDispositionSchema = z.object({
  disposition: z.enum(['restocked', 'damaged', 'under_repair']),
  reason: z.string().trim().max(500).optional(),
})

export const createOrderTransactionSchema = z.object({
  source: z.enum(['instapay', 'manual_adjustment']),
  direction: z.enum(['inflow', 'outflow']),
  amount: z.number().finite().positive('Amount must be greater than 0'),
  reference_number: z.string().trim().max(150).nullable().optional(),
  status: z.enum(['pending', 'verified', 'settled']).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
})
