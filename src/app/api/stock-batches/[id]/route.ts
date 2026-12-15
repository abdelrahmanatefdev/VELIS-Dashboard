import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { updateStockBatchSchema } from '@/lib/validations/stock.schema'
import {
  deleteDraftStockBatch,
  getStockBatchById,
  updateStockBatch,
} from '@/services/stock.service'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }

    const batch = await getStockBatchById(idParsed.data)
    return apiSuccess(batch)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }

    const body = await parseJsonBody(request)
    const bodyParsed = updateStockBatchSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const batch = await updateStockBatch(idParsed.data, bodyParsed.data)
    return apiSuccess(batch)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }

    const result = await deleteDraftStockBatch(idParsed.data)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
