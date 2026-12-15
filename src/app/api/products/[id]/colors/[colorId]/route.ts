import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  updateColorSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import {
  deleteProductColor,
  updateProductColor,
} from '@/services/product.service'

type RouteContext = {
  params: Promise<{ id: string; colorId: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id, colorId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }
    const colorIdParsed = uuidSchema.safeParse(colorId)
    if (!colorIdParsed.success) {
      return apiValidationError(colorIdParsed.error)
    }

    const body = await parseJsonBody(request)
    const bodyParsed = updateColorSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const color = await updateProductColor(
      idParsed.data,
      colorIdParsed.data,
      bodyParsed.data
    )
    return apiSuccess(color)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()
    const { id, colorId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) return apiValidationError(idParsed.error)
    const colorIdParsed = uuidSchema.safeParse(colorId)
    if (!colorIdParsed.success) return apiValidationError(colorIdParsed.error)

    return apiSuccess(
      await deleteProductColor(idParsed.data, colorIdParsed.data)
    )
  } catch (error) {
    return handleApiError(error)
  }
}
