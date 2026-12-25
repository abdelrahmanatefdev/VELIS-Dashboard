'use client'

import { useCallback, useEffect, useState, type SetStateAction } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'
import { displayFinancialAccountName } from '@/lib/financial/account-name'

type Movement = {
  id: string
  movement_type: 'inflow' | 'outflow' | 'transfer_in' | 'transfer_out' | 'opening_balance'
  amount: number
  reference_number: string | null
  description: string | null
  occurred_at: string
  account_name: string
  category: { name: string; accounting_treatment: string } | null
  order_transaction_id: string | null
  stock_batch_id: string | null
}

export default function FinancialTransactionsManager() {
  const [items, setItems] = useState<Movement[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const pageSize = 50
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filters, setFilterState] = useState({ search: '', account: '', direction: '', category: '', from: '', to: '' })
  function setFilters(next: SetStateAction<typeof filters>) {
    setPage(1)
    setFilterState(next)
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value) })
      const response = await fetch(`/api/financial-transactions?${params.toString()}`, { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load financial transactions.'))
      setItems((json.data ?? []) as Movement[])
      setTotal(json.meta?.total ?? 0)
      setTotalPages(json.meta?.totalPages ?? 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load financial transactions.')
    } finally {
      setLoading(false)
    }
  }, [filters, page])

  useEffect(() => { void load() }, [load])

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#2A040C]">Transaction history</h2>
          <p className="mt-1 text-sm text-[#6D0B1E]/70">Manual and automatic movements across your accounts.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="h-10 rounded-xl border border-[#6D0B1E]/15 bg-white px-4 text-sm font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh'}</button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <div className="grid gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Search description or reference<input value={filters.search} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Search transactions…" className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Account<select value={filters.account} onChange={(event) => setFilters((current) => ({ ...current, account: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">All accounts</option><option value="Visa">Visa</option><option value="Bosta Wallet">Bosta Wallet</option><option value="Cash">Cash</option></select></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Direction<select value={filters.direction} onChange={(event) => setFilters((current) => ({ ...current, direction: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">All movements</option><option value="inflow">Money in</option><option value="outflow">Money out</option><option value="transfer">Transfers</option></select></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Category<select value={filters.category} onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">All categories</option>{['Customer payments','Bosta settlements','Owner investments','Loans received','Other income','Fabric purchases','Manufacturing payments','Printing payments','Advertising','Shipping fees','Packaging','Salaries','Rent','Software subscriptions','Refunds','Owner withdrawals','Loan repayments','Other expenses','Stock and production costs','Order collection','Bosta shipping fees','FlexShip collection','Order payment','Order adjustment'].map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">From<input type="date" value={filters.from} onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">To<input type="date" value={filters.to} onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        <div className="flex items-end"><button type="button" onClick={() => setFilters({ search: '', account: '', direction: '', category: '', from: '', to: '' })} className="h-11 rounded-xl border border-[#6D0B1E]/15 px-4 text-sm font-medium text-[#6D0B1E] hover:bg-[#FAF7F8]">Clear filters</button></div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-[#6D0B1E]/10 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-[#FAF7F8] text-[10px] uppercase tracking-[0.14em] text-[#6D0B1E]/65">
              <tr><th className="px-4 py-3 font-bold">Date</th><th className="px-4 py-3 font-bold">Description</th><th className="px-4 py-3 font-bold">Category</th><th className="px-4 py-3 font-bold">Account</th><th className="px-4 py-3 font-bold">Direction</th><th className="px-4 py-3 text-right font-bold">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-[#6D0B1E]/[0.07]">
              {loading && items.length === 0 ? <tr><td colSpan={6} className="px-4 py-12 text-center text-[#6D0B1E]/60">Loading transactions…</td></tr> : items.length === 0 ? <tr><td colSpan={6} className="px-4 py-12 text-center text-[#6D0B1E]/60">No financial movements recorded yet.</td></tr> : items.map((item) => {
                const inflow = item.movement_type === 'inflow' || item.movement_type === 'transfer_in'
                const label = item.movement_type.replace('_', ' ')
                return <tr key={item.id} className="hover:bg-[#FAF7F8]/70">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[#6D0B1E]/70">{new Date(item.occurred_at).toLocaleString()}</td>
                  <td className="max-w-xs px-4 py-3"><p className="truncate font-medium text-[#2A040C]">{item.description || 'Financial movement'}</p>{item.reference_number && <p className="mt-0.5 truncate text-xs text-gray-500">{item.reference_number}</p>}</td>
                  <td className="px-4 py-3 text-[#2A040C]/75">{item.category?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-[#2A040C]/75">{displayFinancialAccountName(item.account_name)}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${inflow ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-[#6D0B1E]'}`}>{label}</span></td>
                  <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${inflow ? 'text-emerald-700' : 'text-[#6D0B1E]'}`}>{inflow ? '+' : '−'} EGP {Number(item.amount).toFixed(2)}</td>
                </tr>
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#6D0B1E]/10 px-4 py-3">
          <p className="text-xs text-[#6D0B1E]/65">{total ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} movements` : 'No movements found'}{totalPages > 0 ? ` · Page ${page} of ${totalPages}` : ''}</p>
          <div className="flex gap-2">
            <button type="button" disabled={loading || page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-xl border border-[#6D0B1E]/15 px-4 py-2 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-40">Previous</button>
            <button type="button" disabled={loading || page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#530816] disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>
    </section>
  )
}
