import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type { z } from 'zod'
import type { openingBalanceSchema } from '@/lib/validations/financial-settings.schema'
import type { financialCategorySchema } from '@/lib/validations/financial-category.schema'

const TRACKED_ACCOUNTS = ['Visa', 'Bosta Wallet', 'Cash'] as const
const AUTOMATION_CATEGORIES = new Set(['Stock and production costs', 'Bosta shipping fees', 'FlexShip collection', 'Order payment', 'Order collection', 'Order adjustment', 'Customer payments'])

export async function listFinancialCategories() {
  const supabase = await createClient()
  const { data, error } = await supabase.from('financial_categories').select('id, name, direction, accounting_treatment, is_active').order('name')
  if (error) throw mapFinancialError(error)
  return (data ?? []).map((category) => ({ ...category, is_system: AUTOMATION_CATEGORIES.has(category.name) }))
}

export async function createFinancialCategory(input: z.infer<typeof financialCategorySchema>) {
  const supabase = await createClient()
  const { data, error } = await supabase.from('financial_categories').insert(input).select('id, name, direction, accounting_treatment, is_active').single()
  if (error) throw mapFinancialError(error)
  return data
}

export async function updateFinancialCategory(id: string, input: z.infer<typeof financialCategorySchema>) {
  const supabase = await createClient()
  const { data: current, error: lookupError } = await supabase.from('financial_categories').select('name').eq('id', id).maybeSingle()
  if (lookupError) throw mapFinancialError(lookupError)
  if (!current) throw new AppError('NOT_FOUND', 'Financial category not found.', 404)
  if (AUTOMATION_CATEGORIES.has(current.name)) throw new AppError('SYSTEM_CATEGORY', 'This category is used by automatic ledger posting and cannot be edited.', 409)
  const { data, error } = await supabase.from('financial_categories').update(input).eq('id', id).select('id, name, direction, accounting_treatment, is_active').single()
  if (error) throw mapFinancialError(error)
  return data
}

export async function deleteFinancialCategory(id: string) {
  const supabase = await createClient()
  const { data: current, error: lookupError } = await supabase.from('financial_categories').select('name').eq('id', id).maybeSingle()
  if (lookupError) throw mapFinancialError(lookupError)
  if (!current) throw new AppError('NOT_FOUND', 'Financial category not found.', 404)
  if (AUTOMATION_CATEGORIES.has(current.name)) throw new AppError('SYSTEM_CATEGORY', 'This category is used by automatic ledger posting and cannot be deleted.', 409)
  const { error } = await supabase.from('financial_categories').delete().eq('id', id)
  if (error?.code === '23503') throw new AppError('CATEGORY_IN_USE', 'This category has transactions and cannot be deleted.', 409)
  if (error) throw mapFinancialError(error)
  return { id }
}

export async function getFinancialSettings() {
  const supabase = await createClient()
  const [{ data, error }, { data: movements, error: movementsError }] = await Promise.all([
    supabase
      .from('financial_account_balances')
      .select('*')
      .in('name', [...TRACKED_ACCOUNTS])
      .order('name'),
    supabase
      .from('financial_movements')
      .select('financial_account_id, movement_type, amount'),
  ])

  if (error) throw mapFinancialError(error)
  if (movementsError) throw mapFinancialError(movementsError)

  const totalsByAccount = new Map<string, { inflow: number; outflow: number }>()
  for (const m of movements ?? []) {
    const entry = totalsByAccount.get(m.financial_account_id) ?? { inflow: 0, outflow: 0 }
    const amt = Number(m.amount) || 0
    if (m.movement_type === 'inflow' || m.movement_type === 'transfer_in') {
      entry.inflow += amt
    } else if (m.movement_type === 'outflow' || m.movement_type === 'transfer_out') {
      entry.outflow += amt
    }
    totalsByAccount.set(m.financial_account_id, entry)
  }

  return (data ?? []).map((row) => {
    const totals = totalsByAccount.get(row.financial_account_id) ?? { inflow: 0, outflow: 0 }
    return {
      ...row,
      total_inflow: totals.inflow,
      total_outflow: totals.outflow,
    }
  })
}

export async function updateOpeningBalance(
  input: z.infer<typeof openingBalanceSchema>
) {
  const supabase = await createClient()
  const { data: account, error: accountError } = await supabase
    .from('financial_accounts')
    .select('id, name')
    .eq('id', input.account_id)
    .maybeSingle()

  if (accountError) throw mapFinancialError(accountError)
  if (!account || !TRACKED_ACCOUNTS.includes(account.name as (typeof TRACKED_ACCOUNTS)[number])) {
    throw new AppError('NOT_FOUND', 'Financial account not found', 404)
  }

  const { error } = await supabase
    .from('financial_accounts')
    .update({
      opening_balance: input.opening_balance,
      opening_balance_at: input.opening_balance_at ?? new Date().toISOString(),
    })
    .eq('id', input.account_id)

  if (error) throw mapFinancialError(error)
  return getFinancialSettings()
}

function mapFinancialError(error: PostgrestError): AppError {
  if (error.code === '42501') {
    return new AppError('PERMISSION_DENIED', 'Only a manager can update account settings.', 403)
  }
  return new AppError('DATABASE_ERROR', 'Failed to load financial settings', 500, {
    code: error.code,
    message: error.message,
  })
}
