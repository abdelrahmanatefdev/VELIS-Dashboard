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
import { deleteBatchExpense, updateBatchExpense } from '@/services/stock.service'

type RouteContext = {
  params: Promise<{ id: string; expenseId: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id, expenseId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }
    const expenseIdParsed = uuidSchema.safeParse(expenseId)
    if (!expenseIdParsed.success) {
      return apiValidationError(expenseIdParsed.error)
    }

    const body = await parseJsonBody(request)
    const bodyParsed = batchExpenseInputSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const batch = await updateBatchExpense(
      idParsed.data,
      expenseIdParsed.data,
      bodyParsed.data
    )
    return apiSuccess(batch)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id, expenseId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }
    const expenseIdParsed = uuidSchema.safeParse(expenseId)
    if (!expenseIdParsed.success) {
      return apiValidationError(expenseIdParsed.error)
    }

    const batch = await deleteBatchExpense(idParsed.data, expenseIdParsed.data)
    return apiSuccess(batch)
  } catch (error) {
    return handleApiError(error)
  }
}
