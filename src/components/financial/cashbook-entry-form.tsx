'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { cashbookRequest, fieldClass, labelClass, localDateTime, Notice, primaryClass, type CashbookOptions } from './cashbook-ui'
import { displayFinancialAccountName } from '@/lib/financial/account-name'

export default function CashbookEntryForm({ mode, onSaved, initialAccountName }: { mode: 'entry' | 'transfer'; onSaved: () => void; initialAccountName?: string }) {
  const [options, setOptions] = useState<CashbookOptions | null>(null)
  const [direction, setDirection] = useState<'inflow' | 'outflow'>('outflow')
  const [account, setAccount] = useState('')
  const [target, setTarget] = useState('')
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(localDateTime)
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const requestId = useRef<string | null>(null)

  useEffect(() => {
    if (options) return
    cashbookRequest().then(setOptions).catch((err: Error) => setError(err.message))
  }, [mode, options])

  useEffect(() => {
    if (!options || !initialAccountName) return
    setAccount((current) => current || options.accounts.find((item) => item.name === initialAccountName)?.id || '')
  }, [initialAccountName, options])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode === 'transfer' && account === target) { setError('Select two different accounts.'); return }
    setBusy(true); setError(''); setSuccess('')
    try {
      requestId.current ??= crypto.randomUUID()
      const common = { id: requestId.current, amount: Number(amount), occurred_at: new Date(date).toISOString(), description, reference: reference || null }
      await cashbookRequest(mode === 'transfer'
        ? { ...common, action: 'transfer', from_account_id: account, to_account_id: target }
        : { ...common, action: 'entry', account_id: account, category_id: category, direction })
      setAmount(''); setDescription(''); setReference(''); setDate(localDateTime())
      requestId.current = null
      setSuccess(mode === 'transfer' ? 'Transfer recorded.' : 'Transaction recorded.')
      onSaved()
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save.') }
    finally { setBusy(false) }
  }

  return <div className="space-y-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-5">
    <Notice error={error} success={success} />
    <form onSubmit={submit} className="space-y-4">
      <h2 className="font-semibold text-[#2A040C]">{mode === 'entry' ? 'Record a transaction' : 'Transfer between accounts'}</h2>
      {mode === 'transfer' && <p className="text-sm text-gray-600">Transfers move money between accounts without creating revenue or expenses.</p>}
      {!options ? <p className="text-sm text-gray-500">Loading accounts and categories…</p> : <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {mode === 'entry' && <label className={labelClass}>Direction<select className={fieldClass} value={direction} onChange={(e) => { setDirection(e.target.value as typeof direction); setCategory('') }}><option value="outflow">Money out</option><option value="inflow">Money in</option></select></label>}
          <label className={labelClass}>{mode === 'transfer' ? 'From account' : 'Account'}<select required className={fieldClass} value={account} onChange={(e) => setAccount(e.target.value)}><option value="">Select account</option>{options.accounts.map((a) => <option key={a.id} value={a.id}>{displayFinancialAccountName(a.name)}</option>)}</select></label>
          {mode === 'transfer' ? <label className={labelClass}>To account<select required className={fieldClass} value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Select account</option>{options.accounts.filter((a) => a.id !== account).map((a) => <option key={a.id} value={a.id}>{displayFinancialAccountName(a.name)}</option>)}</select></label>
            : <label className={labelClass}>Category<select required className={fieldClass} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Select category</option>{options.categories.filter((c) => c.accounting_treatment !== 'transfer' && (c.direction === direction || c.direction === 'both')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          <label className={labelClass}>Amount (EGP)<input required type="number" min="0.01" step="0.01" className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className={labelClass}>Date and time<input required type="datetime-local" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className={labelClass}>Reference (optional)<input className={fieldClass} value={reference} maxLength={150} onChange={(e) => setReference(e.target.value)} /></label>
        </div>
        <label className={labelClass}>Notes<input required maxLength={500} className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe this movement" /></label>
        <button disabled={busy} className={primaryClass}>{busy ? 'Saving…' : mode === 'transfer' ? 'Record transfer' : 'Record transaction'}</button>
      </>}
    </form>
  </div>
}
