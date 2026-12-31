import { connection, type NextRequest } from 'next/server'
import { z } from 'zod'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { getDashboardAnalytics } from '@/services/dashboard.service'

const dashboardQuerySchema = z.object({
  profit_from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid profit_from date')
    .optional(),
  profit_to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid profit_to date')
    .optional(),
})

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()

    const parsed = dashboardQuerySchema.safeParse({
      profit_from: request.nextUrl.searchParams.get('profit_from') || undefined,
      profit_to: request.nextUrl.searchParams.get('profit_to') || undefined,
    })
    if (!parsed.success) return apiValidationError(parsed.error)

    return apiSuccess(
      await getDashboardAnalytics({
        profitFrom: parsed.data.profit_from,
        profitTo: parsed.data.profit_to,
      })
    )
  } catch (error) {
    return handleApiError(error)
  }
}
