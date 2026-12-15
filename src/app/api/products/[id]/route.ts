import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  updateProductSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import { getProductById, updateProduct } from '@/services/product.service'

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

    const product = await getProductById(idParsed.data)
    return apiSuccess(product)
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
    const bodyParsed = updateProductSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const product = await updateProduct(idParsed.data, bodyParsed.data)
    return apiSuccess(product)
  } catch (error) {
    return handleApiError(error)
  }
}
