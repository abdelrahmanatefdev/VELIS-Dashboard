import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type { z } from 'zod'
import type { openingBalanceSchema } from '@/lib/validations/financial-settings.schema'

const TRACKED_ACCOUNTS = ['InstaPay', 'Bosta Wallet'] as const

export async function getFinancialSettings() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('financial_account_balances')
    .select('*')
    .in('name', [...TRACKED_ACCOUNTS])
    .order('name')

  if (error) throw mapFinancialError(error)
  return data ?? []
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
