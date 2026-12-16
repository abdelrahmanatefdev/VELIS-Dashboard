import { connection, type NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { listMovementsQuerySchema } from '@/lib/validations/inventory.schema'
import { listInventoryMovements } from '@/services/inventory.service'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()

    const rawQuery = {
      product_variant_id:
        request.nextUrl.searchParams.get('product_variant_id') ?? undefined,
      movement_type:
        request.nextUrl.searchParams.get('movement_type') ?? undefined,
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    }

    const parsed = listMovementsQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await listInventoryMovements(parsed.data)
    return apiSuccess(result.items, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}
