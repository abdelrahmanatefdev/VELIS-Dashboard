'use client'

import { useEffect, useMemo, useState } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'

type VariantOption = {
  id: string
  sku: string
  product_id: string
  product_name: string
  size_name: string | null
  color_name: string | null
  default_selling_price: number
  available_quantity: number
}
type AccountOption = { id: string; name: string }
type DirectSaleItem = {
  id: string
  variant_id: string | null
  item_name: string | null
  sku_snapshot: string | null
  quantity: number
  unit_selling_price: number
  unit_cost_expense: number
  variant: { id: string; sku: string; product_id: string; product_name: string | null; size: { name: string } | null; color: { name: string } | null } | null
}
type DirectSale = {
  id: string
  order_number: string
  direct_sale_status: 'draft' | 'completed'
  financial_status: string
  direct_sale_date: string | null
  customer_name: string | null
  customer_phone: string | null
  notes: string | null
  created_at: string
  total_order_price: number
  items: DirectSaleItem[]
}
type LineDraft = { variant_id: string; quantity: string; unit_selling_price: string }
type FormDraft = { id?: string; sale_date: string; customer_name: string; customer_phone: string; notes: string; payment_status: 'paid' | 'unpaid'; items: LineDraft[] }
type PageData = { sales: DirectSale[]; variants: VariantOption[]; accounts: AccountOption[]; meta: { page: number; total: number; totalPages: number } }

const money = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 2 })
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
const localDateValue = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const blankForm = (): FormDraft => ({ sale_date: localDateValue(), customer_name: '', customer_phone: '', notes: '', payment_status: 'unpaid', items: [{ variant_id: '', quantity: '1', unit_selling_price: '' }] })

function variantTitle(variant: VariantOption) {
  return [variant.product_name, [variant.size_name, variant.color_name].filter(Boolean).join(' / ')].filter(Boolean).join(' · ')
}

function formatSaleDate(sale: DirectSale) {
  const dateValue = sale.direct_sale_date
    ? new Date(`${sale.direct_sale_date}T12:00:00`)
    : new Date(sale.created_at)
  return Number.isNaN(dateValue.getTime()) ? 'Date unavailable' : dateFormat.format(dateValue)
}

export default function DirectSalesManager() {
  const [data, setData] = useState<PageData | null>(null)
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<FormDraft>(blankForm)
  const [accountId, setAccountId] = useState('')

  useEffect(() => {
    let cancelled = false
    async function fetchSales() {
      setLoading(true)
      setError('')
      try {
        const params = new URLSearchParams({ page: String(page), limit: '25' })
        if (status) params.set('status', status)
        const response = await fetch(`/api/direct-sales?${params}`, { cache: 'no-store' })
        const json = await response.json()
        if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load direct sales.'))
        if (cancelled) return
        setData(json.data as PageData)
        setAccountId((current) => current || (json.data.accounts as AccountOption[]).find((account) => account.name === 'Visa')?.id || json.data.accounts[0]?.id || '')
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load direct sales.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void fetchSales()
    return () => { cancelled = true }
  }, [page, refreshKey, status])

  const selectedVariants = useMemo(() => new Map((data?.variants ?? []).map((variant) => [variant.id, variant])), [data?.variants])
  const total = form.items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_selling_price) || 0), 0)

  function startNewSale() {
    setForm(blankForm())
    setNotice('')
    setError('')
    setFormOpen(true)
  }

  function editSale(sale: DirectSale) {
    setForm({
      id: sale.id,
      sale_date: sale.direct_sale_date ?? localDateValue(),
      customer_name: sale.customer_name ?? '',
      customer_phone: sale.customer_phone ?? '',
      notes: sale.notes ?? '',
      payment_status: sale.financial_status === 'paid' ? 'paid' : 'unpaid',
      items: sale.items.map((item) => ({ variant_id: item.variant_id ?? '', quantity: String(item.quantity), unit_selling_price: String(item.unit_selling_price) })),
    })
    setNotice('')
    setError('')
    setFormOpen(true)
  }

  async function deleteSale(sale: DirectSale) {
    const confirmed = window.confirm(`Delete direct sale ${sale.order_number}?${sale.direct_sale_status === 'completed' ? ' Its stock will be restored and its payment movement removed.' : ''}`)
    if (!confirmed) return
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/direct-sales?id=${encodeURIComponent(sale.id)}`, { method: 'DELETE' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to delete this sale.'))
      setNotice('Direct sale deleted. Any deducted stock was restored and its linked payment was removed.')
      setRefreshKey((current) => current + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete this sale.')
    }
  }

  async function changePaymentStatus(sale: DirectSale) {
    const paid = sale.financial_status !== 'paid'
    if (paid && !accountId) {
      setError('Choose Cash or Visa before marking this sale paid.')
      return
    }
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/direct-sales', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: sale.id, payment_status: paid ? 'paid' : 'unpaid', financial_account_id: paid ? accountId : undefined }),
      })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to update payment status.'))
      setNotice(paid ? 'Sale marked paid. Its payment was recorded in the selected account.' : 'Sale marked unpaid. Its linked payment transaction was removed.')
      setRefreshKey((current) => current + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payment status.')
    }
  }

  function updateLine(index: number, patch: Partial<LineDraft>) {
    setForm((current) => ({ ...current, items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) }))
  }

  async function saveSale(nextStatus: 'draft' | 'completed') {
    setError('')
    setNotice('')
    if (form.items.some((item) => !item.variant_id || !Number(item.quantity) || !Number(item.unit_selling_price))) {
      setError('Choose a variant and enter a positive quantity and unit price for every line.')
      return
    }
    if (nextStatus === 'completed' && !accountId) {
      setError('Choose Cash or Visa to record the payment.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/direct-sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: form.id,
          customer_name: form.customer_name,
          customer_phone: form.customer_phone,
          notes: form.notes,
          sale_date: form.sale_date,
          financial_account_id: nextStatus === 'completed' ? accountId : undefined,
          status: nextStatus,
          payment_status: nextStatus === 'completed' ? form.payment_status : 'unpaid',
          items: form.items.map((item) => ({ variant_id: item.variant_id, quantity: Number(item.quantity), unit_selling_price: Number(item.unit_selling_price) })),
        }),
      })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to save this sale.'))
      setNotice(nextStatus === 'completed' ? 'Sale completed. Stock and account records were updated.' : 'Draft saved. Stock and account balances were not changed.')
      setFormOpen(false)
      setForm(blankForm())
      setRefreshKey((current) => current + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save this sale.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6D0B1E]/60">Sales · Manual</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#2A040C]">Direct Sales</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#6D0B1E]/70">Record walk-in and other sales directly. Customer details are optional; completing a sale deducts FIFO stock and records payment to Cash or Visa.</p>
      </div>
      <button type="button" onClick={startNewSale} className="h-11 rounded-xl bg-[#6D0B1E] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#530816]">New sale</button>
    </header>

    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

    {formOpen && <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#1B0308]/55 p-3 pt-[4vh] backdrop-blur-[2px] sm:p-6 sm:pt-[6vh]">
      <button type="button" aria-label="Close sale form" onClick={() => setFormOpen(false)} className="fixed inset-0 cursor-default" />
      <article role="dialog" aria-modal="true" aria-labelledby="direct-sale-form-title" className="relative z-10 w-full max-w-4xl rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-2xl sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#6D0B1E]/60">{form.id ? 'Edit direct sale' : 'New transaction'}</p><h2 id="direct-sale-form-title" className="mt-1 text-xl font-semibold text-[#2A040C]">{form.id ? 'Update direct sale' : 'Create direct sale'}</h2></div>
        <button type="button" aria-label="Close sale form" onClick={() => setFormOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg text-[#6D0B1E] hover:bg-[#FAF7F8]"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Sale date<input type="date" value={form.sale_date} onChange={(event) => setForm((current) => ({ ...current, sale_date: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Customer name <span className="font-normal">(optional)</span><input value={form.customer_name} onChange={(event) => setForm((current) => ({ ...current, customer_name: event.target.value }))} maxLength={150} placeholder="Walk-in customer" className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Customer phone <span className="font-normal">(optional)</span><input value={form.customer_phone} onChange={(event) => setForm((current) => ({ ...current, customer_phone: event.target.value }))} maxLength={50} inputMode="tel" placeholder="01…" className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
      </div>

      <div className="mt-6 space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-[#2A040C]">Sale items</h3><button type="button" onClick={() => setForm((current) => ({ ...current, items: [...current.items, { variant_id: '', quantity: '1', unit_selling_price: '' }] }))} className="rounded-lg border border-[#6D0B1E]/15 px-3 py-2 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]">Add item</button></div>
        {form.items.map((item, index) => {
          const selected = selectedVariants.get(item.variant_id)
          return <div key={index} className="grid gap-3 rounded-xl border border-[#6D0B1E]/10 bg-[#FFFCFD] p-3 sm:grid-cols-[minmax(0,2fr)_90px_130px_auto] sm:items-end">
            <label className="min-w-0 text-[11px] font-semibold text-[#6D0B1E]/75">Product variant<select value={item.variant_id} onChange={(event) => { const variant = selectedVariants.get(event.target.value); updateLine(index, { variant_id: event.target.value, unit_selling_price: variant ? String(variant.default_selling_price) : '' }) }} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">Select a variant</option>{(data?.variants ?? []).map((variant) => <option key={variant.id} value={variant.id}>{variantTitle(variant)} · SKU {variant.sku} · {variant.available_quantity} available</option>)}</select></label>
            <label className="text-[11px] font-semibold text-[#6D0B1E]/75">Quantity<input type="number" min="1" step="1" value={item.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
            <label className="text-[11px] font-semibold text-[#6D0B1E]/75">Unit price (EGP)<input type="number" min="0.01" step="0.01" value={item.unit_selling_price} onChange={(event) => updateLine(index, { unit_selling_price: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
            <button type="button" disabled={form.items.length === 1} onClick={() => setForm((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }))} className="h-11 rounded-xl border border-[#6D0B1E]/15 px-3 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-40">Remove</button>
            {selected && <p className="text-[11px] text-[#6D0B1E]/60 sm:col-span-4">Default price {money.format(selected.default_selling_price)} · Available now {selected.available_quantity}. Sale price can be changed here.</p>}
          </div>
        })}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-end">
        <label className="text-xs font-semibold text-[#6D0B1E]/75">Notes <span className="font-normal">(optional)</span><input value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} maxLength={2000} placeholder="Sale details" className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#6D0B1E]/75">Payment status<select value={form.payment_status} onChange={(event) => setForm((current) => ({ ...current, payment_status: event.target.value as 'paid' | 'unpaid' }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="paid">Paid</option><option value="unpaid">Unpaid</option></select></label>
          <label className="text-xs font-semibold text-[#6D0B1E]/75">Payment account<select value={accountId} onChange={(event) => setAccountId(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]">{(data?.accounts ?? []).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#6D0B1E]/10 pt-4">
        <p className="text-sm text-[#6D0B1E]/70">Sale total <strong className="ml-1 text-lg text-[#2A040C]">{money.format(total)}</strong></p>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => void saveSale('draft')} className="h-10 rounded-xl border border-[#6D0B1E]/15 px-4 text-sm font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-50">{saving ? 'Saving…' : 'Save draft'}</button><button type="button" disabled={saving} onClick={() => void saveSale('completed')} className="h-10 rounded-xl bg-[#6D0B1E] px-4 text-sm font-semibold text-white hover:bg-[#530816] disabled:opacity-50">{saving ? 'Saving…' : 'Complete sale'}</button></div>
      </div>
      <p className="mt-3 text-[11px] leading-5 text-[#6D0B1E]/55">Saving a draft does not change stock or account balances. Completing a sale deducts available stock by FIFO and records the full payment in the selected account.</p>
      </article>
    </div>}

    <article className="overflow-hidden rounded-2xl border border-[#6D0B1E]/10 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#6D0B1E]/10 px-4 py-4 sm:px-5">
        <div><h2 className="text-sm font-semibold text-[#2A040C]">Sales history</h2><p className="mt-1 text-xs text-[#6D0B1E]/60">{data?.meta.total ?? 0} {data?.meta.total === 1 ? 'sale' : 'sales'}</p></div>
        <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }} aria-label="Filter direct sales by status" className="h-10 rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">All sales</option><option value="draft">Drafts</option><option value="completed">Completed</option></select>
      </div>
      {loading ? <p className="p-10 text-center text-sm text-[#6D0B1E]/65">Loading sales…</p> : !data?.sales.length ? <div className="p-10 text-center"><p className="text-sm font-semibold text-[#2A040C]">No direct sales yet</p><p className="mt-1 text-xs text-[#6D0B1E]/60">Create a sale to see it here.</p></div> : <div className="space-y-2 p-3 sm:p-4">
      {data.sales.map((sale) => {
          const cogs = sale.items.reduce((sum, item) => sum + item.quantity * item.unit_cost_expense, 0)
          const customer = [sale.customer_name, sale.customer_phone].filter(Boolean).join(' · ')
          return <article key={sale.id} className="flex flex-col gap-4 rounded-xl border border-[#6D0B1E]/12 bg-white px-4 py-4 shadow-xs transition hover:border-[#6D0B1E]/25 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold text-[#2A040C]">{sale.order_number}</h3><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${sale.direct_sale_status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{sale.direct_sale_status === 'completed' ? 'Completed' : 'Draft'}</span>{sale.direct_sale_status === 'completed' && <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${sale.financial_status === 'paid' ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'}`}>{sale.financial_status === 'paid' ? 'Paid' : 'Unpaid'}</span>}<span className="rounded-full bg-[#6D0B1E]/[0.07] px-2.5 py-1 text-[10px] font-semibold text-[#6D0B1E]">Direct sale</span></div>
              <p className="mt-1 text-xs text-[#6D0B1E]/65">{formatSaleDate(sale)} · {customer || 'Walk-in customer'}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{sale.items.map((item) => <span key={item.id} className="text-xs text-[#2A040C]/80">{item.variant?.product_name ?? item.item_name ?? 'Product'}{item.variant?.size?.name || item.variant?.color?.name ? ` · ${[item.variant.size?.name, item.variant.color?.name].filter(Boolean).join(' / ')}` : ''} <span className="text-[#6D0B1E]/55">× {item.quantity}</span></span>)}</div>
              {sale.notes && <p className="mt-1.5 truncate text-xs text-[#6D0B1E]/55">{sale.notes}</p>}
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#6D0B1E]/10 pt-3 text-left sm:grid-cols-3 lg:min-w-[330px] lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div><p className="text-[10px] uppercase tracking-wide text-[#2A040C]/45">Total</p><p className="text-sm font-bold tabular-nums text-[#2A040C]">{money.format(sale.total_order_price)}</p></div>
              <div><p className="text-[10px] uppercase tracking-wide text-[#2A040C]/45">COGS</p><p className="text-sm font-semibold tabular-nums text-[#2A040C]/75">{sale.direct_sale_status === 'completed' ? money.format(cogs) : '—'}</p></div>
              <div><p className="text-[10px] uppercase tracking-wide text-[#2A040C]/45">Profit</p><p className={`text-sm font-bold tabular-nums ${sale.direct_sale_status !== 'completed' ? 'text-[#2A040C]/40' : sale.total_order_price - cogs >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{sale.direct_sale_status === 'completed' ? money.format(sale.total_order_price - cogs) : '—'}</p></div>
              <div className="col-span-2 flex gap-2 sm:col-span-3 lg:justify-end">
                <button type="button" onClick={() => editSale(sale)} className="h-9 rounded-lg border border-[#6D0B1E]/15 px-3 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]">Edit</button>
                {sale.direct_sale_status === 'completed' && <button type="button" onClick={() => void changePaymentStatus(sale)} className="h-9 rounded-lg border border-[#6D0B1E]/15 px-3 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]">Mark {sale.financial_status === 'paid' ? 'unpaid' : 'paid'}</button>}
                <button type="button" onClick={() => void deleteSale(sale)} className="h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50">Delete</button>
              </div>
            </div>
          </article>
        })}
      </div>}
      {!loading && (data?.meta.totalPages ?? 0) > 1 && <div className="flex items-center justify-between border-t border-[#6D0B1E]/10 px-4 py-3"><p className="text-xs text-[#6D0B1E]/60">Page {page} of {data?.meta.totalPages}</p><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-lg border border-[#6D0B1E]/15 px-3 py-2 text-xs font-medium text-[#6D0B1E] disabled:opacity-40">Previous</button><button type="button" disabled={page >= (data?.meta.totalPages ?? 0)} onClick={() => setPage((current) => current + 1)} className="rounded-lg bg-[#6D0B1E] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Next</button></div></div>}
    </article>
  </section>
}
