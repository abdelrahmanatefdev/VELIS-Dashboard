import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { updateManualFinancialTransactionSchema } from '@/lib/validations/financial-transactions.schema'
import {
  deleteManualFinancialTransaction,
  updateManualFinancialTransaction,
} from '@/services/financial-transactions.service'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) return apiValidationError(idParsed.error)

    const body = await parseJsonBody(request)
    const bodyParsed = updateManualFinancialTransactionSchema.safeParse(body)
    if (!bodyParsed.success) return apiValidationError(bodyParsed.error)

    const result = await updateManualFinancialTransaction(
      idParsed.data,
      bodyParsed.data
    )
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) return apiValidationError(idParsed.error)

    const result = await deleteManualFinancialTransaction(idParsed.data)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
