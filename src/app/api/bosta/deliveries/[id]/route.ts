import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { bostaIdentifierSchema } from '@/lib/validations/bosta.schema'
import { deliveryService } from '@/services/bosta/delivery.service'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { id } = await context.params
    const parsedId = bostaIdentifierSchema.safeParse(id)
    if (!parsedId.success) {
      return apiValidationError(parsedId.error)
    }

    const result = await deliveryService.getById(
      parsedId.data,
      request.signal
    )
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
