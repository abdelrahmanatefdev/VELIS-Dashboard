import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { adjustInventorySchema } from '@/lib/validations/inventory.schema'
import { adjustInventory } from '@/services/inventory.service'

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()

    const body = await parseJsonBody(request)
    const parsed = adjustInventorySchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await adjustInventory(parsed.data)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
