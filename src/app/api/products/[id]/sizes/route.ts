import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  createSizeSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import {
  createProductSize,
  listProductSizes,
} from '@/services/product.service'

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

    const sizes = await listProductSizes(idParsed.data)
    return apiSuccess(sizes)
  } catch (error) {
    return handleApiError(error)
  }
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
    const bodyParsed = createSizeSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const size = await createProductSize(idParsed.data, bodyParsed.data)
    return apiSuccess(size, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
