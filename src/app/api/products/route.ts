import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import {
  createProductSchema,
  listProductsQuerySchema,
} from '@/lib/validations/product.schema'
import { createProduct, listProducts } from '@/services/product.service'

export async function GET(request: NextRequest) {
  try {
    await requireApiAuth()

    const rawQuery = {
      search: request.nextUrl.searchParams.get('search') ?? undefined,
      is_active: request.nextUrl.searchParams.get('is_active') ?? undefined,
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    }

    const parsed = listProductsQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await listProducts(parsed.data)
    return apiSuccess(result.items, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()

    const body = await parseJsonBody(request)
    const parsed = createProductSchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const product = await createProduct(parsed.data)
    return apiSuccess(product, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
