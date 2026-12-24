'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'
import { compareSizeNames } from '@/lib/products/size-order'
import { COST_TYPES, EXPENSE_TYPES } from '@/lib/validations/stock.schema'

type BatchItem = {
  id: string
  product_variant_id: string
  quantity: number
  variant: {
    id: string
    sku: string
    size: { id: string; name: string } | null
    color: { id: string; name: string; hex_code: string | null } | null
  } | null
}

type ProductVariantOption = {
  id: string
  sku: string
  size: { id: string; name: string; is_active: boolean } | null
  color: {
    id: string
    name: string
    hex_code: string | null
    is_active: boolean
  } | null
}

type BatchCost = {
  id: string
  cost_type: string
  amount: number
}

type BatchExpense = {
  id: string
  expense_type: string
  description: string | null
  amount: number
}

type CostHistory = {
  id: string
  cost_type: string | null
  expense_type: string | null
  description: string | null
  previous_amount: number
  new_amount: number
  change_reason: string | null
  changed_at: string
}

type BatchDetail = {
  id: string
  product_id: string
  batch_number: string
  production_date: string | null
  received_date: string | null
  total_pieces: number
  status: 'Draft' | 'Confirmed' | 'Closed'
  notes: string | null
  product: { id: string; name: string; default_selling_price: number } | null
  items: BatchItem[]
  costs: BatchCost[]
  expenses: BatchExpense[]
  cost_history: CostHistory[]
  cost_summary: {
    total_production_cost: number
    total_expenses: number
    total_batch_cost: number
    cost_per_piece: number
  }
}

export default function BatchDetailManager({ batchId }: { batchId: string }) {
  const router = useRouter()
  const [batch, setBatch] = useState<BatchDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editingItems, setEditingItems] = useState(false)
  const [loadingItemVariants, setLoadingItemVariants] = useState(false)
  const [savingItems, setSavingItems] = useState(false)
  const [itemVariants, setItemVariants] = useState<ProductVariantOption[]>([])
  const [itemQuantityDrafts, setItemQuantityDrafts] = useState<Record<string, string>>({})

  // Cost drafts
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({})
  const [costReason, setCostReason] = useState('')
  const [savingCost, setSavingCost] = useState<string | null>(null)

  // Add expense
  const [expType, setExpType] =
    useState<(typeof EXPENSE_TYPES)[number]>('Advertising')
  const [expDesc, setExpDesc] = useState('')
  const [expAmount, setExpAmount] = useState('')
  const [expReason, setExpReason] = useState('')
  const [addingExp, setAddingExp] = useState(false)

  const applyBatch = useCallback((data: BatchDetail) => {
    setBatch(data)
    const nextCosts: Record<string, string> = {}
    for (const type of COST_TYPES) {
      const existing = data.costs.find((c) => c.cost_type === type)
      nextCosts[type] = existing ? String(existing.amount) : '0'
    }
    setCostDrafts(nextCosts)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await fetch(`/api/stock-batches/${batchId}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: BatchDetail
          error?: ApiErrorPayload
        }
        if (cancelled) return
        if (!res.ok || !json.success || !json.data) {
          setError(
            getReadableApiError(json.error, 'Unable to load batch details.')
          )
          return
        }
        applyBatch(json.data)
      } catch {
        if (!cancelled) {
          setError('Unable to reach the server. Please check your connection.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [applyBatch, batchId])

  async function handleConfirmBatch() {
    setConfirming(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/stock-batches/${batchId}/confirm`, {
        method: 'POST',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: BatchDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to confirm stock batch.')
        )
        return
      }
      applyBatch(json.data)
      setActionMsg(
        'Batch confirmed! Stock layers, inventory balances, and StockReceived movements have been created.'
      )
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setConfirming(false)
    }
  }

  async function handleDeleteBatch() {
    if (!batch || batch.status !== 'Draft') return
    const confirmed = window.confirm(
      `Delete draft batch "${batch.batch_number}"? Its items, costs, and expenses will also be deleted.`
    )
    if (!confirmed) return

    setDeleting(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/stock-batches/${batchId}`, {
        method: 'DELETE',
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to delete draft batch.')
        )
        return
      }
      router.push('/dashboard/stock')
      router.refresh()
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setDeleting(false)
    }
  }

  async function handleStartEditingItems() {
    if (!batch || batch.status === 'Closed') return
    setLoadingItemVariants(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/products/${batch.product_id}/variants`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: ProductVariantOption[]
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to load product variants.')
        )
        return
      }

      const variants = [...(json.data ?? [])].sort((a, b) => {
        const sizeOrder = compareSizeNames(a.size?.name ?? '', b.size?.name ?? '')
        return sizeOrder || (a.color?.name ?? '').localeCompare(b.color?.name ?? '')
      })
      setItemVariants(variants)
      setItemQuantityDrafts(
        Object.fromEntries(
          variants.map((variant) => [
            variant.id,
            String(
              batch.items.find((item) => item.product_variant_id === variant.id)
                ?.quantity ?? 0
            ),
          ])
        )
      )
      setEditingItems(true)
    } catch {
      setActionErr('Unable to reach the server. Please try again.')
    } finally {
      setLoadingItemVariants(false)
    }
  }

  async function handleSaveItems(e: React.FormEvent) {
    e.preventDefault()
    const items: Array<{ product_variant_id: string; quantity: number }> = []
    for (const variant of itemVariants) {
      const rawQuantity = itemQuantityDrafts[variant.id] ?? '0'
      const parsedQuantity = rawQuantity.trim() === '' ? 0 : Number(rawQuantity)
      if (!Number.isInteger(parsedQuantity) || parsedQuantity < 0) {
        setActionErr('Variant quantities must be whole numbers equal to or greater than zero.')
        return
      }
      if (parsedQuantity > 0) {
        items.push({
          product_variant_id: variant.id,
          quantity: parsedQuantity,
        })
      }
    }

    if (items.length === 0) {
      setActionErr('Enter a quantity greater than zero for at least one variant.')
      return
    }

    setSavingItems(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/stock-batches/${batchId}/items`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: BatchDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to save variant quantities.')
        )
        return
      }
      applyBatch(json.data)
      setEditingItems(false)
      setActionMsg('Variant quantities saved.')
    } catch {
      setActionErr('Unable to reach the server. Please try again.')
    } finally {
      setSavingItems(false)
    }
  }

  async function handleSaveCost(costType: string) {
    const amount = Number(costDrafts[costType] ?? 0)
    if (Number.isNaN(amount) || amount < 0) {
      setActionErr('Cost amount must be 0 or greater.')
      return
    }
    setSavingCost(costType)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/stock-batches/${batchId}/costs`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cost_type: costType,
          amount,
          change_reason: costReason.trim() || undefined,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: BatchDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(getReadableApiError(json.error, 'Unable to save cost.'))
        return
      }
      applyBatch(json.data)
      setCostReason('')
      setActionMsg(`Updated ${costType} cost.`)
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setSavingCost(null)
    }
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault()
    const amount = Number(expAmount)
    if (expAmount === '' || Number.isNaN(amount) || amount < 0) {
      setActionErr('Expense amount must be 0 or greater.')
      return
    }
    setAddingExp(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/stock-batches/${batchId}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expense_type: expType,
          description: expDesc.trim() || null,
          amount,
          change_reason: expReason.trim() || undefined,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: BatchDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(getReadableApiError(json.error, 'Unable to add expense.'))
        return
      }
      applyBatch(json.data)
      setExpDesc('')
      setExpAmount('')
      setExpReason('')
      setActionMsg('Expense added.')
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setAddingExp(false)
    }
  }

  async function handleDeleteExpense(expenseId: string) {
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(
        `/api/stock-batches/${batchId}/expenses/${expenseId}`,
        { method: 'DELETE' }
      )
      const json = (await res.json()) as {
        success: boolean
        data?: BatchDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to delete expense.')
        )
        return
      }
      applyBatch(json.data)
    } catch {
      setActionErr('Unable to reach the server.')
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
        Loading batch details...
      </div>
    )
  }

  if (error || !batch) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/stock"
          className="text-sm font-medium text-[#6D0B1E] hover:underline"
        >
          ← Back to Stock Batches
        </Link>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error || 'Stock batch not found.'}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/dashboard/stock"
            className="text-xs font-semibold text-[#6D0B1E] hover:underline"
          >
            ← Back to Stock Batches
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#2A040C]">
            {batch.batch_number}
          </h1>
          <p className="text-sm text-[#6D0B1E]/75">
            Product: {batch.product?.name ?? '—'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="rounded-full bg-[#6D0B1E]/10 px-3 py-1 text-xs font-semibold text-[#6D0B1E]">
            {batch.status}
          </span>
          {batch.status === 'Draft' && (
            <>
              <button
                type="button"
                disabled={confirming || deleting || editingItems || loadingItemVariants || savingItems}
                onClick={handleDeleteBatch}
                className="rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Draft'}
              </button>
              <button
                type="button"
                disabled={confirming || deleting || editingItems || loadingItemVariants || savingItems}
                onClick={handleConfirmBatch}
                className="rounded-xl bg-[#6D0B1E] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#530816] disabled:opacity-50"
              >
                {confirming ? 'Confirming...' : 'Confirm Batch'}
              </button>
            </>
          )}
        </div>
      </div>

      {actionErr && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionErr}
        </div>
      )}
      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {actionMsg}
        </div>
      )}

      {/* Cost Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">Total Pieces</p>
          <p className="mt-1 text-2xl font-bold text-[#2A040C]">
            {batch.total_pieces}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">
            Production Costs
          </p>
          <p className="mt-1 text-2xl font-bold text-[#2A040C]">
            {batch.cost_summary.total_production_cost.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">
            Other Expenses
          </p>
          <p className="mt-1 text-2xl font-bold text-[#2A040C]">
            {batch.cost_summary.total_expenses.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/25 bg-[#6D0B1E] p-4 text-white shadow-xs">
          <p className="text-xs font-medium text-rose-200">Cost Per Piece</p>
          <p className="mt-1 text-2xl font-bold">
            {batch.cost_summary.cost_per_piece.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Batch Items */}
      <section className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#2A040C]">
              Variant Quantities
            </h2>
            <p className="text-xs text-[#2A040C]/60">
              {batch.status === 'Draft'
                ? 'Adjust included variants and quantities before confirming the batch.'
                : 'Confirmed quantities can be adjusted until pieces from this batch are allocated to an order.'}
            </p>
          </div>
          {batch.status !== 'Closed' && !editingItems && (
            <button
              type="button"
              disabled={loadingItemVariants}
              onClick={handleStartEditingItems}
              className="rounded-xl border border-[#6D0B1E]/20 px-4 py-2 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E]/5 disabled:opacity-50"
            >
              {loadingItemVariants ? 'Loading variants...' : 'Edit quantities'}
            </button>
          )}
        </div>

        {editingItems ? (
          <form onSubmit={handleSaveItems} className="space-y-4">
            <div className="rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] px-3.5 py-2.5 text-xs text-[#2A040C]/65">
              Enter quantities for this batch. Set a quantity to 0 to exclude that variant.
            </div>
            {itemVariants.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#6D0B1E]/20 p-5 text-center text-sm text-[#2A040C]/55">
                This product has no variants available to add to the batch.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {itemVariants.map((variant) => (
                  <div
                    key={variant.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#6D0B1E]/12 bg-white px-3.5 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: variant.color?.hex_code ?? '#e2e8f0' }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#2A040C]">
                          {variant.size?.name ?? '—'} / {variant.color?.name ?? '—'}
                        </p>
                        <p className="truncate font-mono text-[10px] text-[#2A040C]/50">
                          {variant.sku}
                        </p>
                      </div>
                    </div>
                    <label className="flex shrink-0 items-center gap-2 text-[11px] font-medium text-[#2A040C]/60">
                      Qty
                      <input
                        type="number"
                        min="0"
                        step="1"
                        aria-label={`Quantity for size ${variant.size?.name ?? 'unknown'}, ${variant.color?.name ?? 'unknown'}`}
                        value={itemQuantityDrafts[variant.id] ?? '0'}
                        onChange={(e) =>
                          setItemQuantityDrafts((prev) => ({
                            ...prev,
                            [variant.id]: e.target.value,
                          }))
                        }
                        className="w-20 rounded-lg border border-[#6D0B1E]/20 bg-[#FAF7F8] px-2.5 py-1.5 text-right text-sm font-semibold text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white"
                      />
                    </label>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={savingItems}
                onClick={() => setEditingItems(false)}
                className="rounded-xl border border-[#6D0B1E]/15 px-4 py-2 text-xs font-semibold text-[#2A040C] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingItems || itemVariants.length === 0}
                className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#530816] disabled:opacity-50"
              >
                {savingItems ? 'Saving...' : 'Save quantities'}
              </button>
            </div>
          </form>
        ) : batch.items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#6D0B1E]/20 p-5 text-center text-sm text-[#2A040C]/55">
            No variant quantities have been added to this batch yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#6D0B1E]/10 bg-[#FAF7F8] text-xs font-semibold uppercase text-[#6D0B1E]/75">
                <tr>
                  <th className="px-4 py-2.5">Size</th>
                  <th className="px-4 py-2.5">Color</th>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5 text-right">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6D0B1E]/10">
                {[...batch.items]
                  .sort((a, b) => {
                    const sizeOrder = compareSizeNames(
                      a.variant?.size?.name ?? '',
                      b.variant?.size?.name ?? ''
                    )
                    return sizeOrder || (a.variant?.color?.name ?? '').localeCompare(b.variant?.color?.name ?? '')
                  })
                  .map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-2.5 font-medium">
                        {item.variant?.size?.name ?? '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 rounded-full border border-black/15"
                            style={{
                              backgroundColor:
                                item.variant?.color?.hex_code ?? '#e2e8f0',
                            }}
                          />
                          <span>{item.variant?.color?.name ?? '—'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[#2A040C]/65">
                        {item.variant?.sku ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {item.quantity}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Costs & Expenses */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[#2A040C]">
            Production Costs
          </h2>

          {batch.status === 'Confirmed' && (
            <input
              type="text"
              value={costReason}
              onChange={(e) => setCostReason(e.target.value)}
              placeholder="Reason for cost change (recorded in history)..."
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-xs outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
          )}

          <div className="space-y-2.5">
            {COST_TYPES.map((type) => (
              <div key={type} className="flex items-center gap-3">
                <span className="w-28 text-xs font-medium text-[#2A040C]/80">
                  {type}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={batch.status === 'Closed'}
                  value={costDrafts[type] ?? '0'}
                  onChange={(e) =>
                    setCostDrafts((prev) => ({
                      ...prev,
                      [type]: e.target.value,
                    }))
                  }
                  className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white disabled:opacity-50"
                />
                {batch.status !== 'Closed' && (
                  <button
                    type="button"
                    disabled={savingCost === type}
                    onClick={() => handleSaveCost(type)}
                    className="rounded-xl bg-[#6D0B1E]/10 px-3 py-1.5 text-xs font-semibold text-[#6D0B1E] hover:bg-[#6D0B1E] hover:text-white disabled:opacity-50"
                  >
                    {savingCost === type ? '...' : 'Save'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[#2A040C]">
            Additional Expenses
          </h2>

          {batch.status !== 'Closed' && (
            <form onSubmit={handleAddExpense} className="space-y-2.5">
              <div className="grid gap-2 sm:grid-cols-[130px_1fr_100px]">
                <select
                  value={expType}
                  onChange={(e) =>
                    setExpType(e.target.value as (typeof EXPENSE_TYPES)[number])
                  }
                  className="rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-2.5 py-1.5 text-xs outline-none"
                >
                  {EXPENSE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Description..."
                  className="rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-xs outline-none"
                />
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0.00"
                  className="rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-xs outline-none"
                />
              </div>
              {batch.status === 'Confirmed' && (
                <input
                  type="text"
                  value={expReason}
                  onChange={(e) => setExpReason(e.target.value)}
                  placeholder="Reason for adding expense..."
                  className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-xs outline-none"
                />
              )}
              <button
                type="submit"
                disabled={addingExp}
                className="rounded-xl bg-[#6D0B1E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#530816] disabled:opacity-50"
              >
                {addingExp ? 'Adding...' : '+ Add Expense'}
              </button>
            </form>
          )}

          {batch.expenses.length === 0 ? (
            <p className="text-sm text-[#2A040C]/55">
              No additional expenses recorded.
            </p>
          ) : (
            <ul className="divide-y divide-[#6D0B1E]/10">
              {batch.expenses.map((exp) => (
                <li
                  key={exp.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <span className="font-semibold text-[#2A040C]">
                      {exp.expense_type}
                    </span>
                    {exp.description && (
                      <p className="text-xs text-[#2A040C]/60">
                        {exp.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-[#6D0B1E]">
                      {Number(exp.amount).toFixed(2)}
                    </span>
                    {batch.status === 'Draft' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Cost History */}
      {batch.cost_history.length > 0 && (
        <section className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
          <h2 className="mb-3 text-base font-semibold text-[#2A040C]">
            Cost Change History
          </h2>
          <div className="space-y-2.5">
            {batch.cost_history.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#2A040C]">
                    {h.cost_type || h.expense_type}
                  </span>{' '}
                  changed from{' '}
                  <span className="font-mono">
                    {Number(h.previous_amount).toFixed(2)}
                  </span>{' '}
                  to{' '}
                  <span className="font-mono font-semibold text-[#6D0B1E]">
                    {Number(h.new_amount).toFixed(2)}
                  </span>
                  {h.change_reason && (
                    <span className="text-[#2A040C]/65">
                      {' '}
                      — {h.change_reason}
                    </span>
                  )}
                </div>
                <span className="text-[#2A040C]/50">
                  {new Date(h.changed_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
