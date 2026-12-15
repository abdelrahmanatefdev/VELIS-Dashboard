import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { createOrderTransactionSchema } from '@/lib/validations/order.schema'
import { createOrderTransaction } from '@/services/order.service'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const parsedId = uuidSchema.safeParse(id)
    if (!parsedId.success) return apiValidationError(parsedId.error)

    const body = await parseJsonBody(request)
    const parsedBody = createOrderTransactionSchema.safeParse(body)
    if (!parsedBody.success) return apiValidationError(parsedBody.error)

    const order = await createOrderTransaction(parsedId.data, parsedBody.data)
    return apiSuccess(order, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
