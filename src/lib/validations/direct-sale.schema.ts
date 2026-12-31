import { z } from 'zod'

export const directSalesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['draft', 'completed']).optional(),
})

export const directSaleInputSchema = z.object({
  id: z.string().uuid().optional(),
  customer_name: z.string().trim().max(150).optional().or(z.literal('')),
  customer_phone: z.string().trim().max(50).optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  sale_date: z.string().date(),
  financial_account_id: z.string().uuid().optional(),
  status: z.enum(['draft', 'completed']),
  payment_status: z.enum(['paid', 'unpaid']).default('paid'),
  items: z.array(z.object({
    variant_id: z.string().uuid(),
    quantity: z.coerce.number().int().min(1).max(10000),
    unit_selling_price: z.coerce.number().finite().positive().max(100000000),
  })).min(1).max(100),
}).superRefine((sale, context) => {
  if (sale.status === 'draft' && sale.payment_status === 'paid') {
    context.addIssue({ code: 'custom', path: ['payment_status'], message: 'Draft sales cannot be marked paid.' })
  }
  if (sale.status === 'completed' && sale.payment_status === 'paid' && !sale.financial_account_id) {
    context.addIssue({ code: 'custom', path: ['financial_account_id'], message: 'Choose the account that received payment.' })
  }
})
