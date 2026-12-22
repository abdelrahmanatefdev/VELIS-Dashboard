import { z } from 'zod'

const id = z.string().uuid()
const amount = z.number().finite().positive().max(9999999999.99)
const dateTime = z.string().datetime()
const description = z.string().trim().min(1).max(500)
const reference = z.string().trim().max(150).nullable().optional()

export const cashbookActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('entry'), id, account_id: id, category_id: id, direction: z.enum(['inflow', 'outflow']), amount, occurred_at: dateTime, description, reference }),
  z.object({ action: z.literal('transfer'), id, from_account_id: id, to_account_id: id, amount, occurred_at: dateTime, description, reference }),
  z.object({ action: z.literal('create_expense'), id, category_id: id, amount, expense_date: z.string().date(), description }),
  z.object({ action: z.literal('update_expense'), id, category_id: id, amount, expense_date: z.string().date(), description }),
  z.object({ action: z.literal('create_category'), name: z.string().trim().min(1).max(100) }),
  z.object({ action: z.literal('confirm_expense'), id }),
  z.object({ action: z.literal('cancel_expense'), id }),
  z.object({ action: z.literal('pay_expense'), id, account_id: id, paid_at: dateTime, reference }),
])
