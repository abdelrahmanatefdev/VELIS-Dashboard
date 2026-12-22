'use client'

import { getReadableApiError } from '@/lib/api/client-error'

export type CashbookOptions = {
  accounts: { id: string; name: string }[]
  categories: { id: string; name: string; direction: string; accounting_treatment: string }[]
  expenseCategories: { id: string; name: string }[]
}

export const fieldClass = 'mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]'
export const labelClass = 'text-xs font-semibold text-[#6D0B1E]/75'
export const primaryClass = 'rounded-xl bg-[#6D0B1E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#530816] disabled:opacity-50'
export const secondaryClass = 'rounded-xl border border-[#6D0B1E]/15 bg-white px-4 py-2.5 text-sm font-medium text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-50'

export function localDateTime() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export async function cashbookRequest(body?: unknown) {
  const response = await fetch('/api/cashbook', body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { cache: 'no-store' })
  const json = await response.json()
  if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to complete the cashbook action.'))
  return json.data
}

export function Notice({ error, success }: { error: string; success: string }) {
  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>
  if (success) return <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>
  return null
}
