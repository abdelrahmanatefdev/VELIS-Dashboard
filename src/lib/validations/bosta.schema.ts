import { z } from 'zod'

export const BOSTA_DELIVERY_TYPES = [
  'SEND',
  'EXCHANGE',
  'CUSTOMER_RETURN_PICKUP',
  'RTO',
  'SIGN_AND_RETURN',
  'FXF_SEND',
] as const

export const bostaIdentifierSchema = z
  .string()
  .trim()
  .min(1, 'Identifier is required')
  .max(100, 'Identifier must be at most 100 characters')
  .regex(
    /^[a-zA-Z0-9_-]+$/,
    'Identifier may only contain letters, numbers, hyphens, and underscores'
  )

export const listBostaDeliveriesQuerySchema = z.object({
  type: z.enum(BOSTA_DELIVERY_TYPES).optional(),
  trackingNumbers: z.string().trim().max(2000).optional(),
  mobilePhones: z.string().trim().max(500).optional(),
  businessReference: z.string().trim().max(200).optional(),
  stateCodes: z
    .string()
    .trim()
    .transform((val) =>
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
    .optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(180).optional(),
})

export const searchBostaDeliveriesBodySchema = z.object({
  type: z.enum(BOSTA_DELIVERY_TYPES).optional(),
  trackingNumbers: z.string().trim().max(2000).optional(),
  mobilePhones: z.string().trim().max(500).optional(),
  businessReference: z.string().trim().max(200).optional(),
  stateCodes: z.array(z.string().trim().min(1)).optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(180).optional(),
})

export const listBostaTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  from: z.string().trim().max(50).optional(),
  to: z.string().trim().max(50).optional(),
})

export const bostaWebhookPayloadSchema = z
  .object({
    _id: z.string().trim().min(1, '_id is required'),
    trackingNumber: z.union([
      z.string().trim().min(1, 'trackingNumber is required'),
      z.number().int().safe(),
    ]).transform((value) => String(value).trim()).pipe(
      z.string().min(1, 'trackingNumber is required')
    ),
    state: z.coerce.number().int(),
    type: z.string().trim().min(1, 'type is required'),
    cod: z.coerce.number().optional(),
    timeStamp: z.coerce.number(),
    isConfirmedDelivery: z.boolean().optional(),
    deliveryPromiseDate: z.string().optional(),
    exceptionReason: z.string().optional(),
    exceptionCode: z.coerce.number().int().optional(),
    businessReference: z.string().optional(),
    numberOfAttempts: z.coerce.number().int().min(0).optional(),
  })
  .passthrough()
