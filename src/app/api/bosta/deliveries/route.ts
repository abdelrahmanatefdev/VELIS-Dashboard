import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  listBostaDeliveriesQuerySchema,
  searchBostaDeliveriesBodySchema,
} from '@/lib/validations/bosta.schema'
import { deliveryService } from '@/services/bosta/delivery.service'

export async function GET(request: NextRequest) {
  try {
    await requireApiAuth()

    const rawQuery = {
      type: request.nextUrl.searchParams.get('type') ?? undefined,
      trackingNumbers:
        request.nextUrl.searchParams.get('trackingNumbers') ?? undefined,
      mobilePhones:
        request.nextUrl.searchParams.get('mobilePhones') ?? undefined,
      businessReference:
        request.nextUrl.searchParams.get('businessReference') ?? undefined,
      stateCodes: request.nextUrl.searchParams.get('stateCodes') ?? undefined,
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    }

    const parsed = listBostaDeliveriesQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await deliveryService.getAll(parsed.data, request.signal)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()

    const body = await parseJsonBody(request)
    const parsed = searchBostaDeliveriesBodySchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await deliveryService.getAll(parsed.data, request.signal)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
