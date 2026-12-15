import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  createStockBatchSchema,
  listStockBatchesQuerySchema,
} from '@/lib/validations/stock.schema'
import { createStockBatch, listStockBatches } from '@/services/stock.service'

export async function GET(request: NextRequest) {
  try {
    await requireApiAuth()

    const rawQuery = {
      product_id: request.nextUrl.searchParams.get('product_id') ?? undefined,
      status: request.nextUrl.searchParams.get('status') ?? undefined,
      search: request.nextUrl.searchParams.get('search') ?? undefined,
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    }

    const parsed = listStockBatchesQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await listStockBatches(parsed.data)
    return apiSuccess(result.items, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()

    const body = await parseJsonBody(request)
    const parsed = createStockBatchSchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const batch = await createStockBatch(parsed.data)
    return apiSuccess(batch, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
