import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { updateOrderSchema } from '@/lib/validations/order.schema'
import { getOrderById, updateOrder } from '@/services/order.service'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const parsed = uuidSchema.safeParse(id)
    if (!parsed.success) return apiValidationError(parsed.error)

    const order = await getOrderById(parsed.data)
    return apiSuccess(order)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const parsedId = uuidSchema.safeParse(id)
    if (!parsedId.success) return apiValidationError(parsedId.error)

    const body = await parseJsonBody(request)
    const parsedBody = updateOrderSchema.safeParse(body)
    if (!parsedBody.success) return apiValidationError(parsedBody.error)

    const order = await updateOrder(parsedId.data, parsedBody.data)
    return apiSuccess(order)
  } catch (error) {
    return handleApiError(error)
  }
}
