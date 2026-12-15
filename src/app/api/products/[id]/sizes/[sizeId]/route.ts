import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  updateSizeSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import {
  deleteProductSize,
  updateProductSize,
} from '@/services/product.service'

type RouteContext = {
  params: Promise<{ id: string; sizeId: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id, sizeId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }
    const sizeIdParsed = uuidSchema.safeParse(sizeId)
    if (!sizeIdParsed.success) {
      return apiValidationError(sizeIdParsed.error)
    }

    const body = await parseJsonBody(request)
    const bodyParsed = updateSizeSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const size = await updateProductSize(
      idParsed.data,
      sizeIdParsed.data,
      bodyParsed.data
    )
    return apiSuccess(size)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()
    const { id, sizeId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) return apiValidationError(idParsed.error)
    const sizeIdParsed = uuidSchema.safeParse(sizeId)
    if (!sizeIdParsed.success) return apiValidationError(sizeIdParsed.error)

    return apiSuccess(
      await deleteProductSize(idParsed.data, sizeIdParsed.data)
    )
  } catch (error) {
    return handleApiError(error)
  }
}
