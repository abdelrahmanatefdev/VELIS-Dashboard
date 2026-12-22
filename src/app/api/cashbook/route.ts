import { connection, type NextRequest } from 'next/server'
import { z } from 'zod'
import { apiSuccess, apiValidationError, handleApiError, parseJsonBody, requireApiAuth } from '@/lib/api/response'
import { cashbookActionSchema } from '@/lib/validations/cashbook.schema'
import { getCashbookOptions, listBusinessExpenses, performCashbookAction } from '@/services/cashbook.service'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    if (request.nextUrl.searchParams.get('view') === 'expenses') {
      const parsed = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(50) }).safeParse({ page: request.nextUrl.searchParams.get('page') ?? undefined, limit: request.nextUrl.searchParams.get('limit') ?? undefined })
      if (!parsed.success) return apiValidationError(parsed.error)
      const result = await listBusinessExpenses(parsed.data.page, parsed.data.limit)
      return apiSuccess(result.items, 200, result.meta)
    }
    return apiSuccess(await getCashbookOptions())
  } catch (error) { return handleApiError(error) }
}

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()
    const parsed = cashbookActionSchema.safeParse(await parseJsonBody(request))
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await performCashbookAction(parsed.data))
  } catch (error) { return handleApiError(error) }
}
