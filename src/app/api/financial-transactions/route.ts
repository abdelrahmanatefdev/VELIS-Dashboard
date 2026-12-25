import { connection, type NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { financialTransactionsQuerySchema } from '@/lib/validations/financial-transactions.schema'
import { listFinancialTransactions } from '@/services/financial-transactions.service'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = financialTransactionsQuerySchema.safeParse({
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
      account: request.nextUrl.searchParams.get('account') ?? undefined,
      accounts: request.nextUrl.searchParams.get('accounts') ?? undefined,
      direction: request.nextUrl.searchParams.get('direction') ?? undefined,
      category: request.nextUrl.searchParams.get('category') ?? undefined,
      from: request.nextUrl.searchParams.get('from') ?? undefined,
      to: request.nextUrl.searchParams.get('to') ?? undefined,
      search: request.nextUrl.searchParams.get('search') ?? undefined,
    })
    if (!parsed.success) return apiValidationError(parsed.error)
    const result = await listFinancialTransactions(parsed.data)
    return apiSuccess(result.items, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}
