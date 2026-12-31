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

export const updateManualFinancialTransactionSchema = z.object({
  account_id: z.string().uuid('Invalid account ID'),
  category_id: z.string().uuid('Invalid category ID'),
  direction: z.enum(['inflow', 'outflow']),
  amount: z.number().finite().positive('Amount must be greater than 0'),
  occurred_at: z.string().datetime({ offset: true }),
  description: z
    .string()
    .trim()
    .min(1, 'Description is required')
    .max(500, 'Description must be at most 500 characters'),
  reference: z.string().trim().max(150).nullable().optional(),
})
