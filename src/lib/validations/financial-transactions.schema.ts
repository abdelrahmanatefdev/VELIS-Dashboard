import { z } from 'zod'

export const financialTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  account: z.enum(['Visa', 'Bosta Wallet', 'Cash']).optional(),
  accounts: z.enum(['velis']).optional(),
  direction: z.enum(['inflow', 'outflow', 'transfer']).optional(),
  category: z.string().trim().max(100).optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  search: z.string().trim().max(100).optional(),
})
