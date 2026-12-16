import { connection, type NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { listInventoryQuerySchema } from '@/lib/validations/inventory.schema'
import { listInventory } from '@/services/inventory.service'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()

    const rawQuery = {
      product_id: request.nextUrl.searchParams.get('product_id') ?? undefined,
      search: request.nextUrl.searchParams.get('search') ?? undefined,
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    }

    const parsed = listInventoryQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await listInventory(parsed.data)
    return apiSuccess(
      { items: result.items, summary: result.summary },
      200,
      result.meta
    )
  } catch (error) {
    return handleApiError(error)
  }
}
