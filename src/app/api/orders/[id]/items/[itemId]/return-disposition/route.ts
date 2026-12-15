import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { resolveReturnDispositionSchema } from '@/lib/validations/order.schema'
import { resolveOrderItemReturn } from '@/services/order.service'

type RouteContext = {
  params: Promise<{ id: string; itemId: string }>
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id, itemId } = await context.params
    const parsedId = uuidSchema.safeParse(id)
    if (!parsedId.success) return apiValidationError(parsedId.error)
    const parsedItemId = uuidSchema.safeParse(itemId)
    if (!parsedItemId.success) return apiValidationError(parsedItemId.error)

    const body = await parseJsonBody(request)
    const parsedBody = resolveReturnDispositionSchema.safeParse(body)
    if (!parsedBody.success) return apiValidationError(parsedBody.error)

    const order = await resolveOrderItemReturn(
      parsedId.data,
      parsedItemId.data,
      parsedBody.data
    )
    return apiSuccess(order)
  } catch (error) {
    return handleApiError(error)
  }
}
