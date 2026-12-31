'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'
import { cashbookRequest, fieldClass, labelClass, localDateTime, type CashbookOptions } from './cashbook-ui'
import DateRangePicker from '@/components/ui/date-range-picker'

type AccountPageConfig = { dbName: 'Bosta Wallet' | 'Visa' | 'Cash'; label: string; description: string }
type AccountBalance = {
  financial_account_id: string
  name: string
  current_balance: number
  opening_balance: number
  total_inflow?: number
  total_outflow?: number
}
type Movement = {
  id: string
  financial_account_id: string
  financial_category_id: string | null
  movement_type: 'inflow' | 'outflow' | 'transfer_in' | 'transfer_out' | 'opening_balance'
  amount: number
  description: string | null
  reference_number: string | null
  occurred_at: string
  account_name: string
  category: { name: string } | null
  is_manual?: boolean
}

function toLocalDateTimeInput(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return localDateTime()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const MERGED_KEY = 'velis'
const money = (value: number) => `EGP ${Number(value || 0).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function movementLabel(type: Movement['movement_type']) {
  if (type === 'inflow') return 'Money in'
  if (type === 'outflow') return 'Money out'
  if (type === 'transfer_in') return 'Transfer in'
  if (type === 'transfer_out') return 'Transfer out'
  return 'Opening balance'
}

function TransactionTable({
  items,
  loading,
  includeAccount,
  showActions = false,
  deletingId,
  onEdit,
  onDelete,
}: {
  items: Movement[]
  loading: boolean
  includeAccount: boolean
  showActions?: boolean
  deletingId?: string | null
  onEdit?: (movement: Movement) => void
  onDelete?: (movement: Movement) => void
}) {
  const columns = (includeAccount ? 6 : 5) + (showActions ? 1 : 0)
  return <div className="overflow-x-auto rounded-xl border border-[#6D0B1E]/10">
    <table className="w-full min-w-[700px] text-left text-xs">
      <thead className="bg-[#FAF7F8] text-[10px] uppercase tracking-wider text-[#6D0B1E]/65"><tr><th className="px-3 py-3 font-bold">Date</th>{includeAccount && <th className="px-3 py-3 font-bold">Account</th>}<th className="px-3 py-3 font-bold">Type</th><th className="px-3 py-3 font-bold">Description</th><th className="px-3 py-3 font-bold">Category</th><th className="px-3 py-3 text-right font-bold">Amount</th>{showActions && <th className="px-3 py-3 text-right font-bold">Actions</th>}</tr></thead>
      <tbody className="divide-y divide-[#6D0B1E]/[0.07]">
        {loading && items.length === 0 ? <tr><td colSpan={columns} className="px-3 py-9 text-center text-[#6D0B1E]/60">Loading transactions…</td></tr> : items.length === 0 ? <tr><td colSpan={columns} className="px-3 py-9 text-center text-[#6D0B1E]/60">No transactions recorded.</td></tr> : items.map((movement) => {
          const inflow = movement.movement_type === 'inflow' || movement.movement_type === 'transfer_in'
          const description = movement.description || movement.reference_number || '—'
          return <tr key={movement.id} className="text-[#2A040C]/75"><td className="whitespace-nowrap px-3 py-3">{dateTime.format(new Date(movement.occurred_at))}</td>{includeAccount && <td className="whitespace-nowrap px-3 py-3 font-medium text-[#2A040C]">{movement.account_name}</td>}<td className="whitespace-nowrap px-3 py-3">{movementLabel(movement.movement_type)}</td><td className="max-w-[300px] truncate px-3 py-3 text-[#2A040C]" title={description}>{description}</td><td className="px-3 py-3">{movement.category?.name ?? (movement.movement_type.startsWith('transfer') ? 'Account transfer' : '—')}</td><td className={`whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums ${inflow ? 'text-emerald-700' : 'text-rose-700'}`}>{inflow ? '+' : '−'}{money(Number(movement.amount))}</td>{showActions && <td className="whitespace-nowrap px-3 py-3 text-right">{movement.is_manual ? <div className="inline-flex items-center gap-1.5"><button type="button" onClick={() => onEdit?.(movement)} disabled={deletingId === movement.id} className="rounded-lg border border-[#6D0B1E]/15 px-2.5 py-1 text-[11px] font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-40">Edit</button><button type="button" onClick={() => onDelete?.(movement)} disabled={deletingId === movement.id} className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40">{deletingId === movement.id ? '…' : 'Delete'}</button></div> : <span className="text-[11px] text-[#2A040C]/35">—</span>}</td>}</tr>
        })}
      </tbody>
    </table>
  </div>
}

export default function FinancialAccountPages({ title, subtitle, accounts, mergeTransactions = false }: { title: string; subtitle: string; accounts: AccountPageConfig[]; mergeTransactions?: boolean }) {
  const [balances, setBalances] = useState<AccountBalance[]>([])
  const [transactions, setTransactions] = useState<Record<string, Movement[]>>({})
  const [pages, setPages] = useState<Record<string, number>>({})
  const [totalPages, setTotalPages] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [transferOpen, setTransferOpen] = useState(false)
  const [manualEntryOpen, setManualEntryOpen] = useState(false)
  const [operatingExpenseOpen, setOperatingExpenseOpen] = useState(false)
  const [editingMovement, setEditingMovement] = useState<Movement | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [categoryOptions, setCategoryOptions] = useState<string[]>([])
  const [velisFilters, setVelisFilters] = useState({
    search: '',
    account: '',
    direction: '',
    category: '',
    from: '',
    to: '',
  })

  function updateVelisFilter(patch: Partial<typeof velisFilters>) {
    setPages((current) => ({ ...current, [MERGED_KEY]: 1 }))
    setVelisFilters((current) => ({ ...current, ...patch }))
  }

  useEffect(() => {
    if (!mergeTransactions) return
    cashbookRequest()
      .then((data) => {
        const loaded = data as CashbookOptions
        setCategoryOptions(loaded.categories.map((c) => c.name))
      })
      .catch(() => {})
  }, [mergeTransactions])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const mergedParams = new URLSearchParams({
        page: String(pages[MERGED_KEY] ?? 1),
        limit: '20',
      })
      if (velisFilters.account) {
        mergedParams.set('account', velisFilters.account)
      } else {
        mergedParams.set('accounts', 'velis')
      }
      if (velisFilters.search.trim()) {
        mergedParams.set('search', velisFilters.search.trim())
      }
      if (velisFilters.direction) {
        mergedParams.set('direction', velisFilters.direction)
      }
      if (velisFilters.category) {
        mergedParams.set('category', velisFilters.category)
      }
      if (velisFilters.from) {
        mergedParams.set('from', velisFilters.from)
      }
      if (velisFilters.to) {
        mergedParams.set('to', velisFilters.to)
      }

      const movementQueries = mergeTransactions
        ? [{ key: MERGED_KEY, label: title, query: mergedParams.toString() }]
        : accounts.map((account) => ({ key: account.dbName, label: account.label, query: `account=${encodeURIComponent(account.dbName)}&page=${pages[account.dbName] ?? 1}&limit=20` }))
      const [balanceResponse, ...movementResponses] = await Promise.all([
        fetch('/api/financial-settings', { cache: 'no-store' }),
        ...movementQueries.map((item) => fetch(`/api/financial-transactions?${item.query}`, { cache: 'no-store' })),
      ])
      const balanceJson = await balanceResponse.json()
      if (!balanceResponse.ok || !balanceJson.success) throw new Error(getReadableApiError(balanceJson.error, 'Unable to load account balances.'))
      setBalances((balanceJson.data ?? []) as AccountBalance[])

      const nextTransactions: Record<string, Movement[]> = {}
      const nextTotalPages: Record<string, number> = {}
      for (const [index, response] of movementResponses.entries()) {
        const json = await response.json()
        if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, `Unable to load ${movementQueries[index].label} transactions.`))
        nextTransactions[movementQueries[index].key] = (json.data ?? []) as Movement[]
        nextTotalPages[movementQueries[index].key] = json.meta?.totalPages ?? 0
      }
      setTransactions(nextTransactions)
      setTotalPages(nextTotalPages)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load financial accounts.')
    } finally {
      setLoading(false)
    }
  }, [accounts, mergeTransactions, pages, title, velisFilters])

  useEffect(() => { void load() }, [load])

  const balanceCard = (account: AccountPageConfig) => {
    const balance = balances.find((row) => row.name === account.dbName)
    const currentBalance = Number(balance?.current_balance ?? 0)
    const moneyIn = Number(balance?.total_inflow ?? 0)
    const moneyOut = Number(balance?.total_outflow ?? 0)
    const totalFlow = moneyIn + moneyOut
    const inShare = totalFlow > 0 ? (moneyIn / totalFlow) * 100 : 50

    return <article key={account.dbName} className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[#2A040C]">{account.label}</h2>
          <p className="mt-1 text-xs text-[#6D0B1E]/60">{account.description}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-5">
        <div
          className="grid h-28 w-28 shrink-0 place-items-center rounded-full"
          style={{
            background: `conic-gradient(#6D0B1E 0% ${inShare}%, #E8BFC7 ${inShare}% 100%)`,
          }}
        >
          <div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-white px-1 text-center">
            <span className="text-xs font-bold leading-tight tabular-nums text-[#2A040C]">
              {Math.round(currentBalance).toLocaleString('en-EG')}
            </span>
            <span className="text-[9px] uppercase tracking-wide text-[#6D0B1E]/55">
              EGP
            </span>
          </div>
        </div>
        <div className="flex-1 space-y-2.5 text-xs">
          <p className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#6D0B1E]" />
            <span className="text-[#6D0B1E]/65">Money in</span>
            <strong className="ml-auto font-semibold tabular-nums text-emerald-700">
              +{money(moneyIn)}
            </strong>
          </p>
          <p className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#E8BFC7]" />
            <span className="text-[#6D0B1E]/65">Money out</span>
            <strong className="ml-auto font-semibold tabular-nums text-rose-700">
              −{money(moneyOut)}
            </strong>
          </p>
          <p className="flex items-center gap-2 border-t border-[#6D0B1E]/10 pt-2">
            <span className="text-[#6D0B1E]/75 font-medium">Current balance</span>
            <strong className="ml-auto font-bold tabular-nums text-[#2A040C]">
              {money(currentBalance)}
            </strong>
          </p>
        </div>
      </div>
    </article>
  }

  const transactionKey = mergeTransactions ? MERGED_KEY : accounts[0].dbName
  const page = pages[transactionKey] ?? 1
  const lastPage = totalPages[transactionKey] ?? 0
  const transactionItems = transactions[transactionKey] ?? []

  async function handleDeleteManual(movement: Movement) {
    if (!window.confirm(`Delete this manual transaction (${money(Number(movement.amount))})?`)) {
      return
    }
    setDeletingId(movement.id)
    setError('')
    try {
      const response = await fetch(`/api/financial-transactions/${movement.id}`, {
        method: 'DELETE',
      })
      const json = await response.json()
      if (!response.ok || !json.success) {
        throw new Error(getReadableApiError(json.error, 'Unable to delete transaction.'))
      }
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete transaction.')
    } finally {
      setDeletingId(null)
    }
  }

  return <section className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6D0B1E]/60">Finance · Accounts</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#2A040C]">{title}</h1><p className="mt-2 text-sm text-[#6D0B1E]/70">{subtitle}</p></div><div className="flex flex-wrap gap-2">{mergeTransactions && <><button type="button" onClick={() => setManualEntryOpen(true)} className="h-10 rounded-xl border border-[#6D0B1E]/15 bg-white px-4 text-sm font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]">Manual entry</button><button type="button" onClick={() => setOperatingExpenseOpen(true)} className="h-10 rounded-xl border border-[#6D0B1E]/15 bg-white px-4 text-sm font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]">Operating expense</button></>}<button type="button" onClick={() => setTransferOpen(true)} className="h-10 rounded-xl bg-[#6D0B1E] px-4 text-sm font-semibold text-white hover:bg-[#530816]">Transfer funds</button><button type="button" onClick={() => void load()} disabled={loading} className="h-10 rounded-xl border border-[#6D0B1E]/15 bg-white px-4 text-sm font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh'}</button></div></header>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {transferOpen && <TransferFundsForm accounts={balances} preferredFrom={accounts.length === 1 ? accounts[0].dbName : 'Visa'} onClose={() => setTransferOpen(false)} onSaved={() => { setTransferOpen(false); void load() }} />}
    {manualEntryOpen && <ManualFinancialEntryForm onClose={() => setManualEntryOpen(false)} onSaved={() => { setManualEntryOpen(false); void load() }} />}
    {operatingExpenseOpen && <ManualFinancialEntryForm operatingExpense onClose={() => setOperatingExpenseOpen(false)} onSaved={() => { setOperatingExpenseOpen(false); void load() }} />}
    {editingMovement && <ManualFinancialEntryForm initialMovement={editingMovement} onClose={() => setEditingMovement(null)} onSaved={() => { setEditingMovement(null); void load() }} />}

    {mergeTransactions ? <>
      <div className="grid gap-4 sm:grid-cols-2">{accounts.map(balanceCard)}</div>
      <article className="overflow-hidden rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-[#2A040C]">Visa and Cash transactions</h2><p className="mt-1 text-xs text-[#6D0B1E]/55">Combined by date, newest first</p></div>{lastPage > 0 && <span className="text-[11px] text-[#6D0B1E]/55">Page {page} of {lastPage}</span>}</div>
        <div className="mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] p-3">
          <input
            type="search"
            value={velisFilters.search}
            onChange={(event) => updateVelisFilter({ search: event.target.value })}
            placeholder="Search description or reference…"
            className="h-9 min-w-[180px] flex-1 rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-xs text-[#2A040C] outline-none focus:border-[#6D0B1E]"
          />
          <select
            value={velisFilters.account}
            onChange={(event) => updateVelisFilter({ account: event.target.value })}
            className="h-9 rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-xs text-[#2A040C] outline-none focus:border-[#6D0B1E]"
          >
            <option value="">All accounts</option>
            <option value="Visa">Visa</option>
            <option value="Cash">Cash</option>
          </select>
          <select
            value={velisFilters.direction}
            onChange={(event) => updateVelisFilter({ direction: event.target.value })}
            className="h-9 rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-xs text-[#2A040C] outline-none focus:border-[#6D0B1E]"
          >
            <option value="">All types</option>
            <option value="inflow">Money in</option>
            <option value="outflow">Money out</option>
            <option value="transfer">Transfers</option>
          </select>
          <select
            value={velisFilters.category}
            onChange={(event) => updateVelisFilter({ category: event.target.value })}
            className="h-9 rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-xs text-[#2A040C] outline-none focus:border-[#6D0B1E]"
          >
            <option value="">All categories</option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <DateRangePicker
            from={velisFilters.from}
            to={velisFilters.to}
            onChange={(nextFrom, nextTo) =>
              updateVelisFilter({ from: nextFrom, to: nextTo })
            }
          />
          {(velisFilters.search ||
            velisFilters.account ||
            velisFilters.direction ||
            velisFilters.category ||
            velisFilters.from ||
            velisFilters.to) && (
            <button
              type="button"
              onClick={() =>
                updateVelisFilter({
                  search: '',
                  account: '',
                  direction: '',
                  category: '',
                  from: '',
                  to: '',
                })
              }
              className="h-9 rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-xs font-semibold text-[#6D0B1E] hover:bg-white/80"
            >
              Clear filters
            </button>
          )}
        </div>
        <TransactionTable items={transactionItems} loading={loading} includeAccount showActions deletingId={deletingId} onEdit={(movement) => setEditingMovement(movement)} onDelete={(movement) => void handleDeleteManual(movement)} />
        <div className="mt-3 flex justify-end gap-2"><button type="button" disabled={loading || page <= 1} onClick={() => setPages((current) => ({ ...current, [MERGED_KEY]: page - 1 }))} className="rounded-lg border border-[#6D0B1E]/15 px-3 py-1.5 text-xs font-medium text-[#6D0B1E] disabled:opacity-40">Previous</button><button type="button" disabled={loading || page >= lastPage} onClick={() => setPages((current) => ({ ...current, [MERGED_KEY]: page + 1 }))} className="rounded-lg bg-[#6D0B1E] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Next</button></div>
      </article>
    </> : accounts.map((account) => <article key={account.dbName} className="overflow-hidden rounded-2xl border border-[#6D0B1E]/10 bg-white shadow-sm">
      <div className="border-b border-[#6D0B1E]/10 bg-gradient-to-r from-[#FAF7F8] to-white p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-[#2A040C]">{account.label}</h2><p className="mt-1 text-xs text-[#6D0B1E]/60">{account.description}</p></div><div className="text-right"><p className="text-[10px] font-bold uppercase tracking-wider text-[#6D0B1E]/55">Current balance</p><p className="mt-1 text-xl font-semibold tabular-nums text-[#6D0B1E]">{money(Number(balances.find((row) => row.name === account.dbName)?.current_balance ?? 0))}</p></div></div></div>
      <div className="p-4 sm:p-5"><div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[#2A040C]">Transactions</h3><p className="mt-1 text-xs text-[#6D0B1E]/55">Most recent account movements</p></div>{lastPage > 0 && <span className="text-[11px] text-[#6D0B1E]/55">Page {page} of {lastPage}</span>}</div><TransactionTable items={transactions[account.dbName] ?? []} loading={loading} includeAccount={false} /><div className="mt-3 flex items-center justify-between gap-3"><span className="text-[11px] text-[#6D0B1E]/50">Balance includes opening balance and recorded movements.</span><div className="flex gap-2"><button type="button" disabled={loading || page <= 1} onClick={() => setPages((current) => ({ ...current, [account.dbName]: page - 1 }))} className="rounded-lg border border-[#6D0B1E]/15 px-3 py-1.5 text-xs font-medium text-[#6D0B1E] disabled:opacity-40">Previous</button><button type="button" disabled={loading || page >= lastPage} onClick={() => setPages((current) => ({ ...current, [account.dbName]: page + 1 }))} className="rounded-lg bg-[#6D0B1E] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Next</button></div></div></div>
    </article>)}
  </section>
}

function TransferFundsForm({ accounts, preferredFrom, onClose, onSaved }: { accounts: AccountBalance[]; preferredFrom: string; onClose: () => void; onSaved: () => void }) {
  const [fromAccount, setFromAccount] = useState('')
  const [toAccount, setToAccount] = useState('')
  const [amount, setAmount] = useState('')
  const [occurredAt, setOccurredAt] = useState(localDateTime)
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const from = accounts.find((account) => account.name === preferredFrom) ?? accounts[0]
    if (from) {
      setFromAccount(from.financial_account_id)
      const target = accounts.find((account) => account.financial_account_id !== from.financial_account_id)
      if (target) setToAccount(target.financial_account_id)
    }
  }, [accounts, preferredFrom])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await cashbookRequest({
        action: 'transfer',
        id: crypto.randomUUID(),
        from_account_id: fromAccount,
        to_account_id: toAccount,
        amount: Number(amount),
        occurred_at: new Date(occurredAt).toISOString(),
        description: description.trim(),
        reference: reference.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record transfer.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#21030A]/55 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="transfer-title" className="w-full max-w-xl rounded-2xl border border-[#6D0B1E]/10 bg-white p-5 shadow-2xl sm:p-6">
      <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6D0B1E]/60">Account movement</p><h2 id="transfer-title" className="mt-1 text-xl font-semibold text-[#2A040C]">Transfer funds</h2><p className="mt-1 text-sm text-[#6D0B1E]/65">Move money between accounts without recording income or expense.</p></div><button type="button" onClick={onClose} disabled={saving} aria-label="Close transfer form" className="rounded-lg px-2 py-1 text-lg text-[#6D0B1E]/65 hover:bg-[#FAF7F8] disabled:opacity-40">×</button></div>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>From account<select required value={fromAccount} onChange={(event) => setFromAccount(event.target.value)} className={fieldClass}><option value="">Choose account</option>{accounts.map((account) => <option key={account.financial_account_id} value={account.financial_account_id}>{account.name}</option>)}</select></label>
          <label className={labelClass}>To account<select required value={toAccount} onChange={(event) => setToAccount(event.target.value)} className={fieldClass}><option value="">Choose account</option>{accounts.filter((account) => account.financial_account_id !== fromAccount).map((account) => <option key={account.financial_account_id} value={account.financial_account_id}>{account.name}</option>)}</select></label>
          <label className={labelClass}>Amount (EGP)<input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Date and time<input required type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Description<input required maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe this transfer" className={fieldClass} /></label>
          <label className={labelClass}>Reference (optional)<input maxLength={150} value={reference} onChange={(event) => setReference(event.target.value)} className={fieldClass} /></label>
        </div>
        <div className="flex justify-end gap-2 border-t border-[#6D0B1E]/10 pt-4"><button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-xl border border-[#6D0B1E]/15 px-4 text-sm font-medium text-[#6D0B1E] disabled:opacity-50">Cancel</button><button type="submit" disabled={saving || !fromAccount || !toAccount || fromAccount === toAccount} className="h-10 rounded-xl bg-[#6D0B1E] px-4 text-sm font-semibold text-white hover:bg-[#530816] disabled:opacity-50">{saving ? 'Saving…' : 'Record transfer'}</button></div>
      </form>
    </section>
  </div>
}

function ManualFinancialEntryForm({
  onClose,
  onSaved,
  operatingExpense = false,
  initialMovement = null,
}: {
  onClose: () => void
  onSaved: () => void
  operatingExpense?: boolean
  initialMovement?: Movement | null
}) {
  const isEditing = Boolean(initialMovement)
  const [options, setOptions] = useState<CashbookOptions | null>(null)
  const [direction, setDirection] = useState<'inflow' | 'outflow'>(
    initialMovement?.movement_type === 'inflow' ? 'inflow' : 'outflow'
  )
  const [accountId, setAccountId] = useState(initialMovement?.financial_account_id ?? '')
  const [categoryId, setCategoryId] = useState(initialMovement?.financial_category_id ?? '')
  const [amount, setAmount] = useState(
    initialMovement ? String(initialMovement.amount) : ''
  )
  const [occurredAt, setOccurredAt] = useState(() =>
    initialMovement ? toLocalDateTimeInput(initialMovement.occurred_at) : localDateTime()
  )
  const [description, setDescription] = useState(initialMovement?.description ?? '')
  const [reference, setReference] = useState(initialMovement?.reference_number ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    cashbookRequest().then((data) => {
      const loaded = data as CashbookOptions
      setOptions(loaded)
      if (!initialMovement) {
        setAccountId(loaded.accounts.find((account) => account.name === 'Visa')?.id ?? loaded.accounts[0]?.id ?? '')
      }
    }).catch((err: Error) => setError(err.message))
  }, [initialMovement])

  const categories = options?.categories.filter((category) => operatingExpense
    ? category.accounting_treatment === 'operating_expense' && (category.direction === 'outflow' || category.direction === 'both')
    : category.accounting_treatment !== 'transfer' && (category.direction === direction || category.direction === 'both')) ?? []

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (initialMovement) {
        const response = await fetch(`/api/financial-transactions/${initialMovement.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            account_id: accountId,
            category_id: categoryId,
            direction,
            amount: Number(amount),
            occurred_at: new Date(occurredAt).toISOString(),
            description: description.trim(),
            reference: reference.trim() || null,
          }),
        })
        const json = await response.json()
        if (!response.ok || !json.success) {
          throw new Error(getReadableApiError(json.error, 'Unable to update the transaction.'))
        }
      } else {
        await cashbookRequest({
          action: 'entry',
          id: crypto.randomUUID(),
          account_id: accountId,
          category_id: categoryId,
          direction,
          amount: Number(amount),
          occurred_at: new Date(occurredAt).toISOString(),
          description: description.trim(),
          reference: reference.trim() || null,
        })
      }
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record the entry.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#21030A]/55 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="manual-entry-title" className="w-full max-w-2xl rounded-2xl border border-[#6D0B1E]/10 bg-white p-5 shadow-2xl sm:p-6">
      <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6D0B1E]/60">Velis account</p><h2 id="manual-entry-title" className="mt-1 text-xl font-semibold text-[#2A040C]">{isEditing ? 'Edit transaction' : operatingExpense ? 'Operating expense' : 'Manual entry'}</h2><p className="mt-1 text-sm text-[#6D0B1E]/65">{isEditing ? 'Update this manual entry in Visa or Cash.' : operatingExpense ? 'Record an operating expense paid from Visa or Cash.' : 'Record money entering or leaving Visa or Cash.'}</p></div><button type="button" onClick={onClose} disabled={saving} aria-label="Close manual entry form" className="rounded-lg px-2 py-1 text-lg text-[#6D0B1E]/65 hover:bg-[#FAF7F8] disabled:opacity-40">×</button></div>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}
      {!options ? <p className="mt-5 text-sm text-[#6D0B1E]/60">Loading accounts and categories…</p> : <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {!operatingExpense && <label className={labelClass}>Direction<select required value={direction} onChange={(event) => { setDirection(event.target.value as typeof direction); setCategoryId('') }} className={fieldClass}><option value="outflow">Money out</option><option value="inflow">Money in</option></select></label>}
          <label className={labelClass}>Account<select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className={fieldClass}><option value="">Choose account</option>{options.accounts.filter((account) => account.name === 'Visa' || account.name === 'Cash').map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
          <label className={labelClass}>Category<select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={fieldClass}><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label className={labelClass}>Amount (EGP)<input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Date and time<input required type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} className={fieldClass} /></label>
          <label className={labelClass}>Reference (optional)<input maxLength={150} value={reference} onChange={(event) => setReference(event.target.value)} className={fieldClass} /></label>
        </div>
        <label className={labelClass}>Notes<input required maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe this movement" className={fieldClass} /></label>
        <div className="flex justify-end gap-2 border-t border-[#6D0B1E]/10 pt-4"><button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-xl border border-[#6D0B1E]/15 px-4 text-sm font-medium text-[#6D0B1E] disabled:opacity-50">Cancel</button><button type="submit" disabled={saving || !accountId || !categoryId} className="h-10 rounded-xl bg-[#6D0B1E] px-4 text-sm font-semibold text-white hover:bg-[#530816] disabled:opacity-50">{saving ? 'Saving…' : isEditing ? 'Save changes' : 'Record entry'}</button></div>
      </form>}
    </section>
  </div>
}
