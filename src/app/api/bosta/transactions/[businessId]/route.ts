import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import {
  bostaIdentifierSchema,
  listBostaTransactionsQuerySchema,
} from '@/lib/validations/bosta.schema'
import { transactionService } from '@/services/bosta/transaction.service'

type RouteContext = {
  params: Promise<{ businessId: string }>
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    await requireApiAuth()

    const { businessId } = await context.params
    const parsedBusinessId = bostaIdentifierSchema.safeParse(businessId)
    if (!parsedBusinessId.success) {
      return apiValidationError(parsedBusinessId.error)
    }

    const rawQuery = {
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
      from: request.nextUrl.searchParams.get('from') ?? undefined,
      to: request.nextUrl.searchParams.get('to') ?? undefined,
    }

    const parsedQuery = listBostaTransactionsQuerySchema.safeParse(rawQuery)
    if (!parsedQuery.success) {
      return apiValidationError(parsedQuery.error)
    }

    const result = await transactionService.getAll(
      parsedBusinessId.data,
      parsedQuery.data,
      request.signal
    )
    return apiSuccess(result)
  } catch (error) {
    return handleApiError(error)
  }
}
