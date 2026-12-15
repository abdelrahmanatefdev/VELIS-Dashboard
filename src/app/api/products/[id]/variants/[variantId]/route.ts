import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  updateVariantSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import { updateProductVariant } from '@/services/product.service'

type RouteContext = {
  params: Promise<{ id: string; variantId: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id, variantId } = await context.params
    const idParsed = uuidSchema.safeParse(id)
    if (!idParsed.success) {
      return apiValidationError(idParsed.error)
    }
    const variantIdParsed = uuidSchema.safeParse(variantId)
    if (!variantIdParsed.success) {
      return apiValidationError(variantIdParsed.error)
    }

    const body = await parseJsonBody(request)
    const bodyParsed = updateVariantSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const variant = await updateProductVariant(
      idParsed.data,
      variantIdParsed.data,
      bodyParsed.data
    )
    return apiSuccess(variant)
  } catch (error) {
    return handleApiError(error)
  }
}
