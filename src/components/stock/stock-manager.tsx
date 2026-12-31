'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'
import { compareSizeNames } from '@/lib/products/size-order'
import { COST_TYPES, EXPENSE_TYPES } from '@/lib/validations/stock.schema'

type StockBatchListItem = {
  id: string
  product_id: string
  batch_number: string
  production_date: string | null
  received_date: string | null
  total_pieces: number
  sold_pieces: number
  sold_pieces_value: number
  status: 'Draft' | 'Confirmed' | 'Closed'
  notes: string | null
  created_at: string
  product: { id: string; name: string; image_url: string | null; default_selling_price: number } | null
  cost_summary: {
    total_production_cost: number
    total_expenses: number
    total_batch_cost: number
    cost_per_piece: number
  }
}

type ProductOption = {
  id: string
  name: string
}

type ProductVariantOption = {
  id: string
  sku: string
  is_active: boolean
  size: { id: string; name: string } | null
  color: { id: string; name: string; hex_code: string | null } | null
}

type DraftExpense = {
  expense_type: (typeof EXPENSE_TYPES)[number]
  description: string
  amount: string
}

const STATUS_BADGE: Record<string, string> = {
  Draft: 'bg-amber-50 text-amber-700 border-amber-200',
  Confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Closed: 'bg-slate-100 text-slate-600 border-slate-200',
}

function BatchStatusDropdown({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const options = [
    { value: 'all', label: 'All statuses' },
    { value: 'Draft', label: 'Draft' },
    { value: 'Confirmed', label: 'Confirmed' },
    { value: 'Closed', label: 'Closed' },
  ]
  const selectedLabel = options.find((option) => option.value === value)?.label ?? 'All statuses'

  useEffect(() => {
    if (!open) return
    function closeOnOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [open])

  return (
    <div ref={rootRef} className="relative w-full sm:w-56">
      <button
        type="button"
        aria-label="Filter batches by status"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}
        className={['flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left text-sm outline-none transition focus:ring-2 focus:ring-[#6D0B1E]/10', open
          ? 'border-[#6D0B1E] bg-white text-[#2A040C]'
          : 'border-[#6D0B1E]/15 bg-[#FAF7F8] text-[#2A040C] hover:border-[#6D0B1E]/35'].join(' ')}
      >
        <span>{selectedLabel}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={['ml-3 h-4 w-4 text-[#6D0B1E] transition-transform', open ? 'rotate-180' : ''].join(' ')}>
          <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="listbox" aria-label="Batch status" className="absolute left-0 right-0 top-full z-30 mt-2 rounded-xl border border-[#6D0B1E]/15 bg-white p-1.5 shadow-lg">
          {options.map((option) => {
            const selected = option.value === value
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => { onChange(option.value); setOpen(false) }}
                className={['flex min-h-10 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition', selected
                  ? 'bg-[#6D0B1E] font-medium text-white'
                  : 'text-[#2A040C] hover:bg-[#FAF7F8]'].join(' ')}
              >
                {option.label}
                {selected && <span aria-hidden="true">✓</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function StockManager() {
  const [batches, setBatches] = useState<StockBatchListItem[]>([])
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [products, setProducts] = useState<ProductOption[]>([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [productMenuOpen, setProductMenuOpen] = useState(false)
  const [variants, setVariants] = useState<ProductVariantOption[]>([])
  const [loadingVariants, setLoadingVariants] = useState(false)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [batchNumber, setBatchNumber] = useState('')
  const [productionDate, setProductionDate] = useState('')
  const [receivedDate, setReceivedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [costs, setCosts] = useState<Record<string, string>>({
    Fabric: '',
    Manufacturer: '',
    Printing: '',
    Embroidery: '',
    Packaging: '',
  })
  const [expenses, setExpenses] = useState<DraftExpense[]>([])
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const fetchBatches = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ limit: '50' })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (search.trim()) params.set('search', search.trim())

      const res = await fetch(`/api/stock-batches?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: StockBatchListItem[]
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setError(getReadableApiError(json.error, 'Unable to load stock batches.'))
        return
      }

      setBatches(json.data ?? [])
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter])

  useEffect(() => {
    let cancelled = false

    async function load() {
      const params = new URLSearchParams({ limit: '50' })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (search.trim()) params.set('search', search.trim())

      try {
        const res = await fetch(`/api/stock-batches?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: StockBatchListItem[]
          error?: ApiErrorPayload
        }

        if (cancelled) return

        if (!res.ok || !json.success) {
          setError(
            getReadableApiError(json.error, 'Unable to load stock batches.')
          )
          return
        }

        setError('')
        setBatches(json.data ?? [])
      } catch {
        if (!cancelled) {
          setError('Unable to reach the server. Please check your connection.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [search, statusFilter])

  async function openCreateModal() {
    setCreateError('')
    setBatchNumber('')
    setProductionDate('')
    setReceivedDate('')
    setNotes('')
    setSelectedProductId('')
    setVariants([])
    setQuantities({})
    setCosts({
      Fabric: '',
      Manufacturer: '',
      Printing: '',
      Embroidery: '',
      Packaging: '',
    })
    setExpenses([])
    setIsCreateOpen(true)

    try {
      const res = await fetch('/api/products?limit=100', { cache: 'no-store' })
      const json = (await res.json()) as {
        success: boolean
        data?: ProductOption[]
      }
      if (res.ok && json.success) {
        setProducts(json.data ?? [])
      }
    } catch {
      // handled on submit if empty
    }
  }

  async function handleSelectProduct(productId: string) {
    setSelectedProductId(productId)
    setVariants([])
    setQuantities({})
    if (!productId) return

    setLoadingVariants(true)
    try {
      const res = await fetch(`/api/products/${productId}/variants`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: ProductVariantOption[]
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success) {
        setCreateError(
          getReadableApiError(json.error, 'Unable to load product variants.')
        )
        return
      }
      setVariants(
        [...(json.data ?? [])].sort((a, b) =>
          compareSizeNames(a.size?.name ?? '', b.size?.name ?? '')
        )
      )
    } catch {
      setCreateError('Unable to load product variants.')
    } finally {
      setLoadingVariants(false)
    }
  }

  const totalDraftPieces = Object.values(quantities).reduce((sum, val) => {
    const n = Number(val)
    return sum + (Number.isInteger(n) && n > 0 ? n : 0)
  }, 0)

  const totalDraftProdCost = COST_TYPES.reduce((sum, type) => {
    const n = Number(costs[type])
    return sum + (!Number.isNaN(n) && n > 0 ? n : 0)
  }, 0)

  const totalDraftExpCost = expenses.reduce((sum, exp) => {
    const n = Number(exp.amount)
    return sum + (!Number.isNaN(n) && n > 0 ? n : 0)
  }, 0)

  const variantsBySize = new Map<string, ProductVariantOption[]>()
  for (const variant of variants) {
    const sizeName = variant.size?.name ?? 'Other sizes'
    const group = variantsBySize.get(sizeName) ?? []
    group.push(variant)
    variantsBySize.set(sizeName, group)
  }
  const orderedVariantGroups = [...variantsBySize.entries()].sort(([a], [b]) =>
    compareSizeNames(a, b)
  )

  const totalDraftBatchCost = totalDraftProdCost + totalDraftExpCost
  const estimatedCostPerPiece =
    totalDraftPieces > 0 ? totalDraftBatchCost / totalDraftPieces : 0

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault()
    setCreateError('')

    if (!selectedProductId) {
      setCreateError('Please select a product.')
      return
    }

    if (!batchNumber.trim()) {
      setCreateError('Batch number is required.')
      return
    }

    const items = Object.entries(quantities)
      .map(([variantId, qty]) => ({
        product_variant_id: variantId,
        quantity: Number(qty),
      }))
      .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0)

    if (items.length === 0) {
      setCreateError('Enter a quantity (> 0) for at least one variant.')
      return
    }

    const costList = COST_TYPES.filter((type) => costs[type] !== '').map(
      (type) => ({
        cost_type: type,
        amount: Number(costs[type]),
      })
    )

    const expenseList = expenses
      .filter((exp) => exp.amount !== '' && Number(exp.amount) >= 0)
      .map((exp) => ({
        expense_type: exp.expense_type,
        description: exp.description.trim() || null,
        amount: Number(exp.amount),
      }))

    setCreating(true)
    try {
      const res = await fetch('/api/stock-batches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: selectedProductId,
          batch_number: batchNumber.trim(),
          production_date: productionDate || null,
          received_date: receivedDate || null,
          notes: notes.trim() || null,
          items,
          costs: costList,
          expenses: expenseList,
        }),
      })

      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setCreateError(
          getReadableApiError(json.error, 'Unable to create stock batch.')
        )
        return
      }

      setIsCreateOpen(false)
      await fetchBatches()
    } catch {
      setCreateError('Unable to reach the server. Please try again.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2A040C]">
            Stock Batches
          </h1>
          <p className="mt-1 text-sm text-[#6D0B1E]/70">
            Record production deliveries, track batch costs, and confirm stock
            into inventory.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="rounded-xl bg-[#6D0B1E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#6D0B1E]/20 transition hover:bg-[#530816]"
        >
          Create Batch
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-xs">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by batch number..."
          className="min-w-[220px] flex-1 rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3.5 py-2 text-sm text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white"
        />

        <BatchStatusDropdown value={statusFilter} onChange={setStatusFilter} />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Batches Table */}
      <div className="overflow-hidden rounded-2xl border border-[#6D0B1E]/12 bg-white shadow-xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-[#6D0B1E]/70">
            Loading stock batches...
          </div>
        ) : batches.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#2A040C]">
              No stock batches found
            </p>
            <p className="mt-1 text-xs text-[#6D0B1E]/65">
              Click &ldquo;Create Batch&rdquo; to record your first production
              delivery.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#6D0B1E]/10 bg-[#FAF7F8] text-xs font-semibold uppercase tracking-wider text-[#6D0B1E]/75">
                <tr>
                  <th className="px-5 py-3.5">Image</th>
                  <th className="px-5 py-3.5">Batch</th>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5">Pieces</th>
                  <th className="px-5 py-3.5">Sold pieces</th>
                  <th className="px-5 py-3.5">Sold Pieces Value</th>
                  <th className="px-5 py-3.5">Total Cost</th>
                  <th className="px-5 py-3.5">Cost / Piece</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6D0B1E]/10">
                {batches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-[#FAF7F8]/70">
                    <td className="px-5 py-3">
                      {batch.product?.image_url ? (
                        <img
                          src={batch.product.image_url}
                          alt={batch.product.name}
                          className="h-12 w-12 rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] object-cover"
                        />
                      ) : (
                        <div
                          aria-label="No product image"
                          className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] text-xs text-[#6D0B1E]/45"
                        >
                          —
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 font-semibold text-[#2A040C]">
                      <Link
                        href={`/dashboard/stock/${batch.id}`}
                        className="hover:text-[#6D0B1E] hover:underline"
                      >
                        {batch.batch_number}
                      </Link>
                      {batch.received_date && (
                        <p className="mt-0.5 text-xs font-normal text-[#2A040C]/55">
                          Received: {batch.received_date}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-[#2A040C]/85">
                      {batch.product?.name ?? '—'}
                    </td>
                    <td className="px-5 py-4 font-medium text-[#2A040C]">
                      {batch.total_pieces}
                    </td>
                    <td className="px-5 py-4 font-medium text-[#2A040C]">
                      {batch.sold_pieces}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap font-medium text-[#2A040C]">
                      EGP {batch.sold_pieces_value.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-5 py-4 text-[#2A040C]/85">
                      {batch.cost_summary.total_batch_cost.toFixed(2)}
                    </td>
                    <td className="px-5 py-4 font-semibold text-[#6D0B1E]">
                      {batch.cost_summary.cost_per_piece.toFixed(2)}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_BADGE[batch.status] ?? ''
                        }`}
                      >
                        {batch.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/dashboard/stock/${batch.id}`}
                        className="rounded-xl bg-[#6D0B1E]/10 px-3.5 py-1.5 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E] hover:text-white"
                      >
                        {batch.status === 'Draft' ? 'Review & Confirm' : 'View'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Batch Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A040C]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[#6D0B1E]/20 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#540817] to-[#6D0B1E] px-6 py-4 text-white">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-rose-200/80">
                  VELIS Production
                </p>
                <h2 className="text-lg font-bold tracking-tight">
                  Create Stock Batch
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-sm text-white hover:bg-white/20"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateBatch} className="space-y-6 p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Product <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={productMenuOpen}
                      onClick={() => setProductMenuOpen((open) => !open)}
                      onKeyDown={(event) => { if (event.key === 'Escape') setProductMenuOpen(false) }}
                      className="flex w-full items-center justify-between rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-left text-sm text-[#2A040C] outline-none transition hover:border-[#6D0B1E]/35 focus:border-[#6D0B1E] focus:bg-white"
                    >
                      <span className={selectedProductId ? 'text-[#2A040C]' : 'text-[#2A040C]/45'}>
                        {products.find((product) => product.id === selectedProductId)?.name ?? 'Select a product...'}
                      </span>
                      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={['ml-3 h-4 w-4 shrink-0 text-[#6D0B1E] transition-transform', productMenuOpen ? 'rotate-180' : ''].join(' ')}>
                        <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    {productMenuOpen && (
                      <div role="listbox" aria-label="Products" className="absolute left-0 right-0 top-full z-30 mt-2 max-h-60 overflow-y-auto rounded-xl border border-[#6D0B1E]/15 bg-white p-1.5 shadow-lg">
                        {products.length === 0 ? (
                          <p className="px-3 py-2 text-sm text-[#2A040C]/55">No products available</p>
                        ) : products.map((product) => {
                          const selected = product.id === selectedProductId
                          return (
                            <button
                              key={product.id}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onClick={() => {
                                handleSelectProduct(product.id)
                                setProductMenuOpen(false)
                              }}
                              className={['flex min-h-10 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition', selected
                                ? 'bg-[#6D0B1E] font-medium text-white'
                                : 'text-[#2A040C] hover:bg-[#FAF7F8]'].join(' ')}
                            >
                              <span>{product.name}</span>
                              {selected && <span aria-hidden="true">✓</span>}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Batch Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    placeholder="e.g. BATCH-2026-001"
                    className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Production Date
                  </label>
                  <input
                    type="date"
                    value={productionDate}
                    onChange={(e) => setProductionDate(e.target.value)}
                    className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Received Date
                  </label>
                  <input
                    type="date"
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                    className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                  />
                </div>
              </div>

              {/* Variant Quantities */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                  Variant Quantities <span className="text-red-500">*</span>
                </label>
                {!selectedProductId ? (
                  <p className="rounded-xl border border-dashed border-[#6D0B1E]/20 p-4 text-xs text-[#6D0B1E]/65">
                    Select a product above to enter quantities for each
                    size/color variant.
                  </p>
                ) : loadingVariants ? (
                  <p className="text-xs text-[#6D0B1E]/65">
                    Loading variants...
                  </p>
                ) : variants.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#6D0B1E]/20 p-4 text-xs text-[#6D0B1E]/65">
                    This product has no variants yet. Add sizes and colors to
                    the product first.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {orderedVariantGroups.map(([sizeName, sizeVariants]) => (
                      <section
                        key={sizeName}
                        className="overflow-hidden rounded-2xl border border-[#6D0B1E]/15 bg-white"
                      >
                        <div className="flex items-center justify-between border-b border-[#6D0B1E]/10 bg-[#FAF7F8] px-4 py-3">
                          <h3 className="text-sm font-bold text-[#2A040C]">
                            Size {sizeName}
                          </h3>
                          <span className="text-xs text-[#2A040C]/55">
                            {sizeVariants.length} {sizeVariants.length === 1 ? 'color' : 'colors'}
                          </span>
                        </div>
                        <div className="grid gap-2 p-3 sm:grid-cols-2">
                          {[...sizeVariants]
                            .sort((a, b) => (a.color?.name ?? '').localeCompare(b.color?.name ?? ''))
                            .map((v) => (
                              <div
                                key={v.id}
                                className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#6D0B1E]/10 px-3 py-2.5"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span
                                    className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                                    style={{ backgroundColor: v.color?.hex_code ?? '#e2e8f0' }}
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-[#2A040C]">
                                      {v.color?.name ?? 'No color'}
                                    </p>
                                    <p className="truncate font-mono text-[10px] text-[#2A040C]/45">
                                      {v.sku}
                                    </p>
                                  </div>
                                </div>
                                <label className="flex shrink-0 items-center gap-2 text-[11px] font-medium text-[#2A040C]/60">
                                  Qty
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="0"
                                    aria-label={`Quantity for size ${sizeName}, ${v.color?.name ?? 'no color'}`}
                                    value={quantities[v.id] ?? ''}
                                    onChange={(e) =>
                                      setQuantities((prev) => ({
                                        ...prev,
                                        [v.id]: e.target.value,
                                      }))
                                    }
                                    className="w-20 rounded-lg border border-[#6D0B1E]/20 bg-[#FAF7F8] px-2.5 py-1.5 text-right text-sm font-semibold text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white"
                                  />
                                </label>
                              </div>
                            ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </div>

              {/* 5 Production Cost Categories */}
              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                  Production Costs (Total for Batch)
                </label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {COST_TYPES.map((costType) => (
                    <div key={costType}>
                      <label className="mb-1 block text-[11px] font-medium text-[#2A040C]/75">
                        {costType}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={costs[costType]}
                        onChange={(e) =>
                          setCosts((prev) => ({
                            ...prev,
                            [costType]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Additional Expenses */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Additional Expenses
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setExpenses((prev) => [
                        ...prev,
                        {
                          expense_type: 'Advertising',
                          description: '',
                          amount: '',
                        },
                      ])
                    }
                    className="rounded-lg border border-[#6D0B1E]/20 px-3 py-1 text-xs font-semibold text-[#6D0B1E] hover:bg-[#6D0B1E]/10"
                  >
                    + Add Expense
                  </button>
                </div>

                {expenses.map((exp, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2 sm:grid-cols-[140px_1fr_120px_auto]"
                  >
                    <select
                      value={exp.expense_type}
                      onChange={(e) =>
                        setExpenses((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  expense_type: e.target
                                    .value as DraftExpense['expense_type'],
                                }
                              : item
                          )
                        )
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
                      placeholder="Description..."
                      value={exp.description}
                      onChange={(e) =>
                        setExpenses((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, description: e.target.value }
                              : item
                          )
                        )
                      }
                      className="rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-xs outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={exp.amount}
                      onChange={(e) =>
                        setExpenses((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, amount: e.target.value }
                              : item
                          )
                        )
                      }
                      className="rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-1.5 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setExpenses((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-xl border border-[#6D0B1E]/15 px-2.5 text-xs text-red-600 hover:bg-red-50"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>

              {/* Notes */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional delivery or manufacturer notes..."
                  className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                />
              </div>

              {/* Live Cost Preview */}
              <div className="grid grid-cols-3 gap-3 rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8] p-4 text-center">
                <div>
                  <p className="text-[11px] font-medium text-[#6D0B1E]/70">
                    Total Pieces
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#2A040C]">
                    {totalDraftPieces}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#6D0B1E]/70">
                    Total Batch Cost
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#2A040C]">
                    {totalDraftBatchCost.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#6D0B1E]/70">
                    Est. Cost / Piece
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#6D0B1E]">
                    {estimatedCostPerPiece.toFixed(2)}
                  </p>
                </div>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-[#6D0B1E]/10 pt-4">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-xl border border-[#6D0B1E]/20 px-4 py-2 text-sm font-medium text-[#2A040C] hover:bg-[#FAF7F8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#6D0B1E] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#530816] disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Save Draft Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
