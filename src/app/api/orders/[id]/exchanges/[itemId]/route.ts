import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { apiSuccess, apiValidationError, handleApiError, parseJsonBody, requireApiAuth } from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { processExchangeItem } from '@/services/order.service'

const exchangeSchema = z.object({
  outgoing_variant_id: uuidSchema.optional(),
  return_stock_layer_id: uuidSchema.optional(),
  disposition: z.enum(['restocked', 'damaged', 'under_repair']).optional(),
}).refine((value) => Boolean(value.outgoing_variant_id || (value.return_stock_layer_id && value.disposition)), {
  message: 'Select a replacement variant or a return layer and disposition',
})

export async function POST(request: NextRequest, context: { params: Promise<{ id: string; itemId: string }> }) {
  try {
    await requireApiAuth()
    const { id, itemId } = await context.params
    const ids = z.object({ id: uuidSchema, itemId: uuidSchema }).safeParse({ id, itemId })
    if (!ids.success) return apiValidationError(ids.error)
    const body = exchangeSchema.safeParse(await parseJsonBody(request))
    if (!body.success) return apiValidationError(body.error)
    return apiSuccess(await processExchangeItem(ids.data.id, ids.data.itemId, body.data))
  } catch (error) {
    return handleApiError(error)
  }
}
