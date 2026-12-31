import { connection, type NextRequest } from 'next/server'
import { apiSuccess, apiValidationError, handleApiError, parseJsonBody, requireApiAuth } from '@/lib/api/response'
import { directSaleInputSchema, directSalesQuerySchema } from '@/lib/validations/direct-sale.schema'
import { deleteDirectSale, listDirectSales, saveDirectSale, setDirectSalePaymentStatus } from '@/services/direct-sales.service'
import { z } from 'zod'

export async function GET(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = directSalesQuerySchema.safeParse({
      page: request.nextUrl.searchParams.get('page') ?? undefined,
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
      status: request.nextUrl.searchParams.get('status') || undefined,
    })
    if (!parsed.success) return apiValidationError(parsed.error)
    const result = await listDirectSales(parsed.data)
    return apiSuccess(result, 200, result.meta)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = directSaleInputSchema.safeParse(await parseJsonBody(request))
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await saveDirectSale(parsed.data), 201)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = z.object({ id: z.string().uuid() }).safeParse({
      id: request.nextUrl.searchParams.get('id'),
    })
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await deleteDirectSale(parsed.data.id))
  } catch (error) {
    return handleApiError(error)
  }
}

export async function PATCH(request: NextRequest) {
  await connection()
  try {
    await requireApiAuth()
    const parsed = z.object({
      id: z.string().uuid(),
      payment_status: z.enum(['paid', 'unpaid']),
      financial_account_id: z.string().uuid().optional(),
    }).superRefine((input, context) => {
      if (input.payment_status === 'paid' && !input.financial_account_id) {
        context.addIssue({ code: 'custom', path: ['financial_account_id'], message: 'Choose Cash or Visa to record payment.' })
      }
    }).safeParse(await parseJsonBody(request))
    if (!parsed.success) return apiValidationError(parsed.error)
    return apiSuccess(await setDirectSalePaymentStatus(
      parsed.data.id,
      parsed.data.payment_status === 'paid',
      parsed.data.financial_account_id
    ))
  } catch (error) {
    return handleApiError(error)
  }
}
