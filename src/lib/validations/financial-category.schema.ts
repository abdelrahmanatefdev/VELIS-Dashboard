import { z } from 'zod'

export const financialCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  direction: z.enum(['inflow', 'outflow', 'both']),
  accounting_treatment: z.enum(['revenue', 'inventory_asset', 'cogs', 'operating_expense', 'equity', 'liability', 'transfer', 'none']),
})

export const financialCategoryIdSchema = z.string().uuid()
