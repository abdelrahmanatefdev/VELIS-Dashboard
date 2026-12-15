import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  createColorSchema,
  uuidSchema,
} from '@/lib/validations/product.schema'
import {
  createProductColor,
  listProductColors,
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

    const colors = await listProductColors(idParsed.data)
    return apiSuccess(colors)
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
    const bodyParsed = createColorSchema.safeParse(body)
    if (!bodyParsed.success) {
      return apiValidationError(bodyParsed.error)
    }

    const color = await createProductColor(idParsed.data, bodyParsed.data)
    return apiSuccess(color, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
