import { connection, type NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
  requireApiAuth,
} from '@/lib/api/response'
import { openingBalanceSchema } from '@/lib/validations/financial-settings.schema'
import {
  getFinancialSettings,
  updateOpeningBalance,
} from '@/services/financial-settings.service'

export async function GET() {
  await connection()
  try {
    await requireApiAuth()
    return apiSuccess(await getFinancialSettings())
  } catch (error) {
    return handleApiError(error)
  }
}

export async function PATCH(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = openingBalanceSchema.safeParse(await parseJsonBody(request))
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await updateOpeningBalance(parsed.data))
  } catch (error) {
    return handleApiError(error)
  }
}
