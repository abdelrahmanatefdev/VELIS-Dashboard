import { connection, type NextRequest } from 'next/server'
import { apiSuccess, apiValidationError, handleApiError, parseJsonBody, requireApiAuth } from '@/lib/api/response'
import { financialCategorySchema } from '@/lib/validations/financial-category.schema'
import { createFinancialCategory, listFinancialCategories } from '@/services/financial-settings.service'

export async function GET() {
  await connection()
  try { await requireApiAuth(); return apiSuccess(await listFinancialCategories()) }
  catch (error) { return handleApiError(error) }
}

export async function POST(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = financialCategorySchema.safeParse(await parseJsonBody(request))
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await createFinancialCategory(parsed.data), 201)
  } catch (error) { return handleApiError(error) }
}
