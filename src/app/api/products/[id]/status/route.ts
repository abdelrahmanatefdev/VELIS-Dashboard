import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  statusUpdateSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import { updateProductStatus } from '@/services/product.service'

type RouteContext = {
  params: Promise<{ id: string }>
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
    const bodyParsed = statusUpdateSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const product = await updateProductStatus(
      idParsed.data,
      bodyParsed.data.is_active
    )
    return apiSuccess(product)
  } catch (error) {
    return handleApiError(error)
  }
}
