import type { PostgrestError } from '@supabase/supabase-js'
import type { z } from 'zod'
import type { cashbookActionSchema } from '@/lib/validations/cashbook.schema'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'

export async function getCashbookOptions() {
  const db = await createClient()
  const [accounts, categories, expenseCategories] = await Promise.all([
    db.from('financial_accounts').select('id, name').eq('is_active', true).order('name'),
    db.from('financial_categories').select('id, name, direction, accounting_treatment').eq('is_active', true).order('name'),
    db.from('expense_categories').select('id, name').eq('is_active', true).order('name'),
  ])
  for (const result of [accounts, categories, expenseCategories]) if (result.error) throw cashbookError(result.error)
  return { accounts: accounts.data ?? [], categories: categories.data ?? [], expenseCategories: expenseCategories.data ?? [] }
}

export async function listBusinessExpenses(page: number, limit: number) {
  const db = await createClient()
  const { data, error, count } = await db.from('business_expenses').select('*', { count: 'exact' })
    .order('expense_date', { ascending: false }).order('created_at', { ascending: false })
    .range((page - 1) * limit, page * limit - 1)
  if (error) throw cashbookError(error)
  const ids = (data ?? []).map((expense: { id: string }) => expense.id)
  const payments = ids.length ? await db.from('financial_movements').select('business_expense_id, financial_account_id, occurred_at').in('business_expense_id', ids) : { data: [], error: null }
  if (payments.error) throw cashbookError(payments.error)
  const paymentByExpense = new Map((payments.data ?? []).map((payment: { business_expense_id: string }) => [payment.business_expense_id, payment]))
  return { items: (data ?? []).map((expense: { id: string }) => ({ ...expense, payment: paymentByExpense.get(expense.id) ?? null })), meta: { page, limit, total: count ?? 0, totalPages: Math.ceil((count ?? 0) / limit) } }
}

export async function performCashbookAction(input: z.infer<typeof cashbookActionSchema>) {
  const db = await createClient()
  if (input.action === 'create_category') {
    const { data, error } = await db.from('expense_categories').insert({ name: input.name }).select('id, name').single()
    if (error) throw cashbookError(error)
    return data
  }
  let result
  if (input.action === 'entry') {
    result = await db.rpc('record_manual_financial_movement', { p_id: input.id, p_account_id: input.account_id, p_category_id: input.category_id, p_direction: input.direction, p_amount: input.amount, p_occurred_at: input.occurred_at, p_description: input.description, p_reference: input.reference ?? null })
  } else if (input.action === 'transfer') {
    result = await db.rpc('transfer_financial_funds', { p_id: input.id, p_from: input.from_account_id, p_to: input.to_account_id, p_amount: input.amount, p_occurred_at: input.occurred_at, p_description: input.description, p_reference: input.reference ?? null })
  } else {
    const args = input.action === 'create_expense' || input.action === 'update_expense'
      ? { p_id: input.id, p_action: input.action === 'create_expense' ? 'create' : 'update', p_category_id: input.category_id, p_description: input.description, p_amount: input.amount, p_date: input.expense_date }
      : input.action === 'pay_expense'
        ? { p_id: input.id, p_action: 'pay', p_account_id: input.account_id, p_paid_at: input.paid_at, p_reference: input.reference ?? null }
        : { p_id: input.id, p_action: input.action === 'confirm_expense' ? 'confirm' : 'cancel' }
    result = await db.rpc('manage_business_expense', args)
  }
  if (result.error) throw cashbookError(result.error)
  return result.data
}

function cashbookError(error: PostgrestError) {
  if (error.code === 'P0001') return new AppError('BUSINESS_RULE_VIOLATION', error.message, 400)
  if (error.code === '42501') return new AppError('PERMISSION_DENIED', 'Manager access is required.', 403)
  if (error.code === '23505') return new AppError('DUPLICATE_ENTRY', 'This entry has already been recorded.', 409)
  return new AppError('DATABASE_ERROR', 'Unable to complete the cashbook action', 500, { code: error.code, message: error.message })
}
