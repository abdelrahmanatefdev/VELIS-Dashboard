import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { batchExpenseInputSchema } from '@/lib/validations/stock.schema'
import { addBatchExpense } from '@/services/stock.service'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }

    const body = await parseJsonBody(request)
    const bodyParsed = batchExpenseInputSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const batch = await addBatchExpense(idParsed.data, bodyParsed.data)
    return apiSuccess(batch, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
