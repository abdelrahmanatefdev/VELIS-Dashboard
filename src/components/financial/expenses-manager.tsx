'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'
import { cashbookRequest, fieldClass, labelClass, localDateTime, Notice, primaryClass, secondaryClass, type CashbookOptions } from './cashbook-ui'

type Expense = {
  id: string
  category_id: string
  description: string
  amount: number
  expense_date: string
  status: 'draft' | 'confirmed' | 'cancelled'
  payment: { financial_account_id: string; occurred_at: string } | null
}

export default function ExpensesManager() {
  const [options, setOptions] = useState<CashbookOptions | null>(null)
  const [items, setItems] = useState<Expense[]>([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(localDateTime().slice(0, 10))
  const [newCategory, setNewCategory] = useState('')
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [paying, setPaying] = useState<string | null>(null)
  const [account, setAccount] = useState('')
  const [paidAt, setPaidAt] = useState(localDateTime)
  const [reference, setReference] = useState('')

  const loadOptions = useCallback(async () => {
    setOptions(await cashbookRequest())
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch(`/api/cashbook?view=expenses&page=${page}&limit=50`, { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load expenses.'))
      setItems(json.data ?? []); setPages(json.meta?.totalPages ?? 0)
    } finally { setLoading(false) }
  }, [page])

  useEffect(() => {
    void loadOptions().catch((err: Error) => setError(err.message))
    void load().catch((err: Error) => setError(err.message))
  }, [load, loadOptions])

  function resetForm() {
    setEditing(null); setCategory(''); setDescription(''); setAmount('')
    setDate(localDateTime().slice(0, 10))
  }

  async function act(body: unknown, message: string, after?: () => void) {
    setBusy(true); setError(''); setSuccess('')
    try {
      await cashbookRequest(body)
      after?.(); setSuccess(message)
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to complete action.') }
    finally { setBusy(false) }
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    void act({ action: 'update_expense', id: editing,
      category_id: category, description, amount: Number(amount), expense_date: date }, 'Draft saved.', resetForm)
  }

  function edit(expense: Expense) {
    setEditing(expense.id); setCategory(expense.category_id)
    setDescription(expense.description); setAmount(String(expense.amount)); setDate(expense.expense_date)
    setError(''); setSuccess('')
  }

  function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void act({ action: 'pay_expense', id: paying, account_id: account, paid_at: new Date(paidAt).toISOString(), reference: reference || null },
      'Payment recorded.', () => { setPaying(null); setReference(''); setAccount('') })
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    try {
      const created = await cashbookRequest({ action: 'create_category', name: newCategory })
      await loadOptions(); setCategory(created.id); setNewCategory(''); setCategoryOpen(false); setSuccess('Category added.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to add category.') }
    finally { setBusy(false) }
  }

  return <section className="space-y-6">
    <header>
      <h2 className="text-xl font-semibold tracking-tight text-[#2A040C]">Expense management</h2>
      <p className="mt-1 text-sm text-[#6D0B1E]/70">Track incurred expenses and record payments from your accounts.</p>
    </header>
    <Notice error={error} success={success} />
    <div className="space-y-4 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondaryClass} onClick={() => setCategoryOpen(!categoryOpen)}>{categoryOpen ? 'Close category form' : 'Add category'}</button>
      </div>
      {categoryOpen && <form onSubmit={addCategory} className="flex flex-wrap items-end gap-2">
        <label className={labelClass}>Category name<input required maxLength={100} className={fieldClass} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} /></label>
        <button disabled={busy} className={primaryClass}>Add category</button>
      </form>}
      {editing && <form onSubmit={saveDraft} className="space-y-4 border-t border-[#6D0B1E]/10 pt-4">
        <h2 className="font-semibold text-[#2A040C]">Edit draft</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelClass}>Category<select required className={fieldClass} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Select category</option>{options?.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={labelClass}>Amount (EGP)<input required type="number" min="0.01" step="0.01" className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className={labelClass}>Expense date<input required type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <label className={labelClass}>Description<input required maxLength={500} className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <div className="flex gap-2">
          <button disabled={busy || !options} className={primaryClass}>Save draft</button>
          <button type="button" disabled={busy} className={secondaryClass} onClick={resetForm}>Cancel edit</button>
        </div>
      </form>}
    </div>
    <div className="space-y-3">
      <h2 className="text-lg font-semibold text-[#2A040C]">Expense records</h2>
      {loading && <p className="text-sm text-gray-500">Loading expenses…</p>}
      {!loading && !items.length && <p className="rounded-2xl bg-white p-6 text-sm text-gray-500">No expenses recorded yet.</p>}
      {items.map((expense) => {
        const status = expense.payment ? 'Paid' : expense.status
        return <article key={expense.id} className="space-y-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="font-semibold text-[#2A040C]">{expense.description}</h3>
              <p className="mt-1 text-xs text-gray-500">{options?.expenseCategories.find((c) => c.id === expense.category_id)?.name ?? 'Expense'} · {expense.expense_date.split('-').reverse().join('/')}</p></div>
            <div className="text-right"><p className="font-semibold text-[#2A040C]">EGP {Number(expense.amount).toLocaleString('en', { minimumFractionDigits: 2 })}</p>
              <span className="text-xs capitalize text-[#6D0B1E]">{status}</span></div>
          </div>
          {!expense.payment && expense.status !== 'cancelled' && <div className="flex flex-wrap gap-2">
            {expense.status === 'draft' && <>
              <button disabled={busy} className={secondaryClass} onClick={() => edit(expense)}>Edit draft</button>
              <button disabled={busy} className={primaryClass} onClick={() => void act({ action: 'confirm_expense', id: expense.id }, 'Expense confirmed.')}>Confirm</button>
            </>}
            {expense.status === 'confirmed' && <button disabled={busy} className={primaryClass} onClick={() => { setPaying(paying === expense.id ? null : expense.id); setPaidAt(localDateTime()); setError(''); setSuccess('') }}>Record payment</button>}
            <button disabled={busy} className={secondaryClass} onClick={() => void act({ action: 'cancel_expense', id: expense.id }, 'Expense cancelled.')}>Cancel expense</button>
          </div>}
          {expense.payment && <p className="text-xs text-gray-500">Paid from {options?.accounts.find((a) => a.id === expense.payment?.financial_account_id)?.name ?? 'account'} · {new Date(expense.payment.occurred_at).toLocaleDateString('en-GB')}</p>}
          {paying === expense.id && !expense.payment && expense.status === 'confirmed' && <form onSubmit={pay} className="space-y-3 border-t border-[#6D0B1E]/10 pt-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={labelClass}>Pay from<select required className={fieldClass} value={account} onChange={(e) => setAccount(e.target.value)}><option value="">Select account</option>{options?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              <label className={labelClass}>Payment time<input required type="datetime-local" className={fieldClass} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></label>
              <label className={labelClass}>Reference (optional)<input maxLength={150} className={fieldClass} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
            </div><button disabled={busy} className={primaryClass}>Confirm payment</button>
          </form>}
        </article>
      })}
      {pages > 1 && <div className="flex items-center justify-between"><button disabled={page <= 1 || loading} className={secondaryClass} onClick={() => setPage(page - 1)}>Previous</button><span className="text-sm text-gray-500">Page {page} of {pages}</span><button disabled={page >= pages || loading} className={secondaryClass} onClick={() => setPage(page + 1)}>Next</button></div>}
    </div>
  </section>
}
