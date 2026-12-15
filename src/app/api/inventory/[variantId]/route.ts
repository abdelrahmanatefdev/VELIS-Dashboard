import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { uuidSchema } from '@/lib/validations/product.schema'
import { getVariantInventory } from '@/services/inventory.service'

type RouteContext = {
  params: Promise<{ variantId: string }>
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { variantId } = await context.params
    const parsed = uuidSchema.safeParse(variantId)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await getVariantInventory(parsed.data)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
