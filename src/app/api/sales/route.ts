import { connection, type NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { salesQuerySchema } from '@/lib/validations/sales.schema'
import { listSales } from '@/services/sales.service'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()

    const parsed = salesQuerySchema.safeParse({
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
      search: request.nextUrl.searchParams.get('search') || undefined,
      status: request.nextUrl.searchParams.get('status') || undefined,
      type: request.nextUrl.searchParams.get('type') || undefined,
      date_from: request.nextUrl.searchParams.get('date_from') || undefined,
      date_to: request.nextUrl.searchParams.get('date_to') || undefined,
    })
    if (!parsed.success) return apiValidationError(parsed.error)

    const result = await listSales(parsed.data)
    return apiSuccess(result.items, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}
