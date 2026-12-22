import { connection, type NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { listOrdersQuerySchema } from '@/lib/validations/order.schema'
import { listOrders } from '@/services/order.service'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()

    const rawQuery = {
      search: request.nextUrl.searchParams.get('search') ?? undefined,
      financial_status:
        request.nextUrl.searchParams.get('financial_status') ?? undefined,
      return_disposition_status:
        request.nextUrl.searchParams.get('return_disposition_status') ??
        undefined,
      state_value: request.nextUrl.searchParams.get('state_value') ?? undefined,
      delivery_type: request.nextUrl.searchParams.get('delivery_type') ?? undefined,
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    }

    const parsed = listOrdersQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await listOrders(parsed.data)
    return apiSuccess(result.items, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}
