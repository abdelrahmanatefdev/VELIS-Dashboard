'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'

type Category = { id: string; name: string; direction: 'inflow' | 'outflow' | 'both'; accounting_treatment: string; is_active: boolean; is_system?: boolean }
const treatments = ['revenue', 'inventory_asset', 'cogs', 'operating_expense', 'equity', 'liability', 'transfer', 'none']
const initial = { name: '', direction: 'outflow' as Category['direction'], accounting_treatment: 'operating_expense' }

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  const json = await response.json()
  if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to save financial category.'))
  return json.data
}

export default function FinancialCategoriesSettings() {
  const [categories, setCategories] = useState<Category[]>([])
  const [draft, setDraft] = useState(initial)
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try { setCategories(await request('/api/financial-categories')) }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load categories.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('')
    try {
      const url = editing ? `/api/financial-categories/${editing}` : '/api/financial-categories'
      await request(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) })
      setDraft(initial); setEditing(null); setSuccess(editing ? 'Category updated.' : 'Category created.'); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save category.') }
    finally { setBusy(false) }
  }

  async function remove(category: Category) {
    if (!window.confirm(`Delete “${category.name}”?`)) return
    setBusy(true); setError(''); setSuccess('')
    try { await request(`/api/financial-categories/${category.id}`, { method: 'DELETE' }); setSuccess('Category deleted.'); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to delete category.') }
    finally { setBusy(false) }
  }

  return <section className="space-y-4">
    <div><h2 className="text-xl font-semibold text-[#2A040C]">Financial categories</h2><p className="mt-1 text-sm text-[#6D0B1E]/65">Manage categories used for manual entries and transaction reports.</p></div>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
    <form onSubmit={save} className="grid gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs font-semibold text-[#6D0B1E]/75">Name<input required maxLength={100} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C]" /></label>
      <label className="text-xs font-semibold text-[#6D0B1E]/75">Direction<select value={draft.direction} onChange={(event) => setDraft((current) => ({ ...current, direction: event.target.value as Category['direction'] }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C]"><option value="inflow">Money in</option><option value="outflow">Money out</option><option value="both">Both</option></select></label>
      <label className="text-xs font-semibold text-[#6D0B1E]/75">Accounting treatment<select value={draft.accounting_treatment} onChange={(event) => setDraft((current) => ({ ...current, accounting_treatment: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal capitalize text-[#2A040C]">{treatments.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
      <div className="flex items-end gap-2"><button disabled={busy} className="h-11 rounded-xl bg-[#6D0B1E] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : editing ? 'Save changes' : 'Add category'}</button>{editing && <button type="button" onClick={() => { setEditing(null); setDraft(initial) }} className="h-11 rounded-xl border border-[#6D0B1E]/15 px-3 text-sm text-[#6D0B1E]">Cancel</button>}</div>
    </form>
    <div className="overflow-hidden rounded-2xl border border-[#6D0B1E]/10 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-[#FAF7F8] text-[10px] uppercase tracking-wider text-[#6D0B1E]/65"><tr><th className="px-4 py-3">Category</th><th className="px-4 py-3">Direction</th><th className="px-4 py-3">Treatment</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-[#6D0B1E]/[0.07]">{loading ? <tr><td colSpan={4} className="px-4 py-9 text-center text-[#6D0B1E]/60">Loading categories…</td></tr> : categories.map((category) => <tr key={category.id}><td className="px-4 py-3 font-medium text-[#2A040C]">{category.name}{category.is_system && <span className="ml-2 rounded-full bg-[#FAF7F8] px-2 py-1 text-[10px] font-semibold text-[#6D0B1E]/65">System</span>}</td><td className="px-4 py-3 capitalize text-[#6D0B1E]/75">{category.direction}</td><td className="px-4 py-3 capitalize text-[#6D0B1E]/75">{category.accounting_treatment.replaceAll('_', ' ')}</td><td className="px-4 py-3 text-right">{category.is_system ? <span className="text-xs text-[#6D0B1E]/45">Required</span> : <span className="inline-flex gap-2"><button type="button" disabled={busy} onClick={() => { setEditing(category.id); setDraft({ name: category.name, direction: category.direction, accounting_treatment: category.accounting_treatment }) }} className="rounded-lg border border-[#6D0B1E]/15 px-3 py-1.5 text-xs font-medium text-[#6D0B1E]">Edit</button><button type="button" disabled={busy} onClick={() => void remove(category)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700">Delete</button></span>}</td></tr>)}</tbody></table></div></div>
  </section>
}
