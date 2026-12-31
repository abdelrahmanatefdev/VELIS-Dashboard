import { z } from 'zod'

export const openingBalanceSchema = z.object({
  account_id: z.string().uuid(),
  opening_balance: z.coerce.number().finite().min(0).max(9999999999.99),
  opening_balance_at: z.string().datetime({ offset: true }).nullable().optional(),
})
