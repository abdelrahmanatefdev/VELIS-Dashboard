import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { createClient } from '@/lib/supabase/server'
import { searchBostaDeliveriesBodySchema } from '@/lib/validations/bosta.schema'
import { syncDeliveriesFromBosta } from '@/services/bosta/order-sync.service'

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()

    let rawBody: unknown = {}
    try {
      rawBody = await parseJsonBody(request)
    } catch {
      rawBody = {}
    }

    const parsed = searchBostaDeliveriesBodySchema.safeParse(rawBody)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const supabase = await createClient()
    const result = await syncDeliveriesFromBosta(parsed.data, supabase)
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
