'use client'

import { useCallback, useEffect, useState } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'
import { displayFinancialAccountName } from '@/lib/financial/account-name'
import FinancialCategoriesSettings from './financial-categories-settings'

type Account = {
  financial_account_id: string
  name: string
  account_type: string
  opening_balance: number
  opening_balance_at: string | null
  current_balance: number
}

export default function FinancialSettingsManager() {
  const [activeTab, setActiveTab] = useState<'accounts' | 'categories'>('accounts')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [balances, setBalances] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/financial-settings', { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load financial settings.'))
      const rows = (json.data ?? []) as Account[]
      setAccounts(rows)
      setBalances(Object.fromEntries(rows.map((row) => [row.financial_account_id, String(row.opening_balance ?? 0)])))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load financial settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function save(account: Account) {
    setSaving(account.financial_account_id)
    setError('')
    setSuccess('')
    try {
      const response = await fetch('/api/financial-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_id: account.financial_account_id,
          opening_balance: balances[account.financial_account_id],
          opening_balance_at: account.opening_balance_at
            ? new Date(account.opening_balance_at).toISOString()
            : new Date().toISOString(),
        }),
      })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to save opening balance.'))
      const rows = (json.data ?? []) as Account[]
      setAccounts(rows)
      setBalances(Object.fromEntries(rows.map((row) => [row.financial_account_id, String(row.opening_balance ?? 0)])))
      setSuccess(`${displayFinancialAccountName(account.name)} opening balance saved.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save opening balance.')
    } finally {
      setSaving(null)
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6D0B1E]/60">Finance</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#2A040C]">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#6D0B1E]/70">Set the balance each account had when you started tracking it. New stock costs and settled Bosta ledger entries will update the account balances automatically.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}

      <div role="tablist" aria-label="Financial settings" className="flex w-full gap-1 rounded-xl border border-[#6D0B1E]/10 bg-white p-1.5 shadow-sm sm:w-fit">
        <button
          type="button"
          role="tab"
          id="account-settings-tab"
          aria-selected={activeTab === 'accounts'}
          aria-controls="account-settings-panel"
          onClick={() => setActiveTab('accounts')}
          className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold transition sm:flex-none ${activeTab === 'accounts' ? 'bg-[#6D0B1E] text-white shadow-sm' : 'text-[#6D0B1E]/70 hover:bg-[#FAF7F8]'}`}
        >
          Account settings
        </button>
        <button
          type="button"
          role="tab"
          id="financial-categories-tab"
          aria-selected={activeTab === 'categories'}
          aria-controls="financial-categories-panel"
          onClick={() => setActiveTab('categories')}
          className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold transition sm:flex-none ${activeTab === 'categories' ? 'bg-[#6D0B1E] text-white shadow-sm' : 'text-[#6D0B1E]/70 hover:bg-[#FAF7F8]'}`}
        >
          Financial categories
        </button>
      </div>

      {activeTab === 'accounts' ? <div role="tabpanel" id="account-settings-panel" aria-labelledby="account-settings-tab" className="grid gap-4 lg:grid-cols-2">
        {loading ? <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-6 text-sm text-[#6D0B1E]/65">Loading accounts…</div> : accounts.map((account) => (
          <article key={account.financial_account_id} className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-[#2A040C]">{displayFinancialAccountName(account.name)}</h2>
                <p className="mt-1 text-xs capitalize text-[#6D0B1E]/60">{account.account_type} account</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D0B1E]/55">Current balance</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-[#6D0B1E]">EGP {Number(account.current_balance ?? 0).toFixed(2)}</p>
              </div>
            </div>
            <label className="mt-6 block text-xs font-semibold text-[#2A040C]" htmlFor={`opening-${account.financial_account_id}`}>Opening balance (EGP)</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id={`opening-${account.financial_account_id}`}
                inputMode="decimal"
                type="number"
                min="0"
                step="0.01"
                value={balances[account.financial_account_id] ?? ''}
                onChange={(event) => setBalances((current) => ({ ...current, [account.financial_account_id]: event.target.value }))}
                className="h-11 min-w-0 flex-1 rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm outline-none focus:border-[#6D0B1E] focus:ring-2 focus:ring-[#6D0B1E]/10"
              />
              <button type="button" onClick={() => void save(account)} disabled={saving !== null || !balances[account.financial_account_id] || Number(balances[account.financial_account_id]) < 0} className="h-11 rounded-xl bg-[#6D0B1E] px-5 text-sm font-semibold text-white transition hover:bg-[#540817] disabled:cursor-not-allowed disabled:opacity-50">
                {saving === account.financial_account_id ? 'Saving…' : 'Save balance'}
              </button>
            </div>
            <p className="mt-2 text-xs text-[#6D0B1E]/55">Account balance = opening balance + recorded money movements.</p>
          </article>
        ))}
      </div> : <div role="tabpanel" id="financial-categories-panel" aria-labelledby="financial-categories-tab"><FinancialCategoriesSettings /></div>}
    </section>
  )
}
