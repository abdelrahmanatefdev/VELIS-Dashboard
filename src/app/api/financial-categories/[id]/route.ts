import { connection, type NextRequest } from 'next/server'
import { apiSuccess, apiValidationError, handleApiError, parseJsonBody, requireApiAuth } from '@/lib/api/response'
import { financialCategoryIdSchema, financialCategorySchema } from '@/lib/validations/financial-category.schema'
import { deleteFinancialCategory, updateFinancialCategory } from '@/services/financial-settings.service'

type RouteProps = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: RouteProps) {
  await connection()
  try {
    await requireApiAuth()
    const { id } = await params
    const validId = financialCategoryIdSchema.safeParse(id)
    if (!validId.success) return apiValidationError(validId.error)
    const parsed = financialCategorySchema.safeParse(await parseJsonBody(request))
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await updateFinancialCategory(id, parsed.data))
  } catch (error) { return handleApiError(error) }
}

export async function DELETE(_request: NextRequest, { params }: RouteProps) {
  await connection()
  try {
    await requireApiAuth()
    const { id } = await params
    const validId = financialCategoryIdSchema.safeParse(id)
    if (!validId.success) return apiValidationError(validId.error)
    return apiSuccess(await deleteFinancialCategory(id))
  } catch (error) { return handleApiError(error) }
}
