import type { PostgrestError } from '@supabase/supabase-js'
import type { z } from 'zod'
import type {
  financialTransactionsQuerySchema,
  updateManualFinancialTransactionSchema,
} from '@/lib/validations/financial-transactions.schema'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'

export async function listFinancialTransactions(
  query: z.infer<typeof financialTransactionsQuerySchema>
) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1
  let movementQuery = supabase
    .from('financial_movements')
    .select('id, financial_account_id, financial_category_id, movement_type, amount, reference_number, description, occurred_at, order_transaction_id, stock_batch_id, transfer_group_id', { count: 'exact' })
  if (query.category) {
    const { data: category, error } = await supabase.from('financial_categories').select('id').eq('name', query.category).maybeSingle()
    if (error) throw mapFinancialError(error)
    if (!category) return { items: [], meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } }
    movementQuery = movementQuery.eq('financial_category_id', category.id)
  }
  if (query.accounts === 'velis') {
    const { data: accounts, error } = await supabase.from('financial_accounts').select('id').in('name', ['Visa', 'Cash'])
    if (error) throw mapFinancialError(error)
    const accountIds = (accounts ?? []).map((account) => account.id)
    if (accountIds.length === 0) return { items: [], meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } }
    movementQuery = movementQuery.in('financial_account_id', accountIds)
  } else if (query.account) {
    const { data: account, error } = await supabase.from('financial_accounts').select('id').eq('name', query.account).maybeSingle()
    if (error) throw mapFinancialError(error)
    if (!account) return { items: [], meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } }
    movementQuery = movementQuery.eq('financial_account_id', account.id)
  }
  if (query.direction === 'inflow') movementQuery = movementQuery.in('movement_type', ['inflow', 'transfer_in'])
  if (query.direction === 'outflow') movementQuery = movementQuery.in('movement_type', ['outflow', 'transfer_out'])
  if (query.direction === 'transfer') movementQuery = movementQuery.in('movement_type', ['transfer_in', 'transfer_out'])
  if (query.from) movementQuery = movementQuery.gte('occurred_at', `${query.from}T00:00:00`)
  if (query.to) movementQuery = movementQuery.lte('occurred_at', `${query.to}T23:59:59.999`)
  if (query.search) {
    const term = query.search.replace(/[,%()]/g, ' ').trim()
    if (term) movementQuery = movementQuery.or(`description.ilike.%${term}%,reference_number.ilike.%${term}%`)
  }

  const { data, error, count } = await movementQuery.order('occurred_at', { ascending: false }).range(from, to)

  if (error) throw mapFinancialError(error)

  const accountIds = [...new Set((data ?? []).map((row) => row.financial_account_id))]
  const categoryIds = [...new Set((data ?? []).map((row) => row.financial_category_id).filter((id): id is string => Boolean(id)))]
  const [accountsResult, categoriesResult] = await Promise.all([
    accountIds.length ? supabase.from('financial_accounts').select('id, name').in('id', accountIds) : Promise.resolve({ data: [], error: null }),
    categoryIds.length ? supabase.from('financial_categories').select('id, name, accounting_treatment').in('id', categoryIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (accountsResult.error) throw mapFinancialError(accountsResult.error)
  if (categoriesResult.error) throw mapFinancialError(categoriesResult.error)
  const accountNames = new Map((accountsResult.data ?? []).map((account) => [account.id, account.name]))
  const categories = new Map((categoriesResult.data ?? []).map((category) => [category.id, category]))
  return mapRows(data ?? [], count ?? 0, query, accountNames, categories)
}

function mapRows(rows: Array<{ id: string; financial_account_id: string; financial_category_id: string | null; movement_type: string; amount: number; reference_number: string | null; description: string | null; occurred_at: string; order_transaction_id: string | null; stock_batch_id: string | null; transfer_group_id: string | null }>, count: number, query: z.infer<typeof financialTransactionsQuerySchema>, accountNames: Map<string, string>, categories: Map<string, { id: string; name: string; accounting_treatment: string }>) {
  return {
    items: rows.map((movement) => ({
      ...movement,
      account_name: accountNames.get(movement.financial_account_id) ?? 'Account',
      category: movement.financial_category_id ? categories.get(movement.financial_category_id) ?? null : null,
      is_manual:
        !movement.order_transaction_id &&
        !movement.stock_batch_id &&
        !movement.transfer_group_id &&
        (movement.movement_type === 'inflow' || movement.movement_type === 'outflow'),
    })),
    meta: { page: query.page, limit: query.limit, total: count, totalPages: count ? Math.ceil(count / query.limit) : 0 },
  }
}

export async function updateManualFinancialTransaction(
  id: string,
  input: z.infer<typeof updateManualFinancialTransactionSchema>
) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('update_manual_financial_movement', {
    p_id: id,
    p_account_id: input.account_id,
    p_category_id: input.category_id,
    p_direction: input.direction,
    p_amount: input.amount,
    p_occurred_at: input.occurred_at,
    p_description: input.description,
    p_reference: input.reference ?? null,
  })
  if (error) throw mapFinancialError(error)
  return { id: data }
}

export async function deleteManualFinancialTransaction(id: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('delete_manual_financial_movement', {
    p_id: id,
  })
  if (error) throw mapFinancialError(error)
  return { id: data }
}

function mapFinancialError(error: PostgrestError): AppError {
  if (error.code === 'P0001') {
    return new AppError('BUSINESS_RULE_VIOLATION', error.message, 400)
  }
  if (error.code === '42501') {
    return new AppError('PERMISSION_DENIED', 'Only a manager can manage financial transactions.', 403)
  }
  return new AppError('DATABASE_ERROR', 'Failed to process financial transaction', 500, {
    code: error.code,
    message: error.message,
  })
}
