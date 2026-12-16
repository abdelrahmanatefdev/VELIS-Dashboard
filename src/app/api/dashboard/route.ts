import { connection } from 'next/server'
import { apiSuccess, handleApiError, requireApiAuth } from '@/lib/api/response'
import { getDashboardAnalytics } from '@/services/dashboard.service'

export async function GET() {
  await connection()
  try {
    await requireApiAuth()
    return apiSuccess(await getDashboardAnalytics())
  } catch (error) {
    return handleApiError(error)
  }
}
