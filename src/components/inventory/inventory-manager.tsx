'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'
import { compareSizeNames } from '@/lib/products/size-order'
import { ADJUSTMENT_ACTIONS } from '@/lib/validations/inventory.schema'

type InventoryRow = {
  id: string
  product_variant_id: string
  on_hand_quantity: number
  damaged_quantity: number
  under_repair_quantity: number
  available_quantity: number
  updated_at: string
  variant: {
    id: string
    sku: string
    product_id: string
    product: {
      id: string
      name: string
      image_url: string | null
      default_selling_price: number
    }
    size: { id: string; name: string } | null
    color: { id: string; name: string; hex_code: string | null } | null
  }
}

type ProductInventoryGroup = {
  product: InventoryRow['variant']['product']
  on_hand_quantity: number
  available_quantity: number
  damaged_quantity: number
  under_repair_quantity: number
  variants: InventoryRow[]
}

type InventorySummary = {
  on_hand_quantity: number
  available_quantity: number
  damaged_quantity: number
  under_repair_quantity: number
  variant_count: number
}

type StockLayer = {
  id: string
  original_quantity: number
  remaining_quantity: number
  damaged_quantity: number
  under_repair_quantity: number
  available_quantity: number
  initial_unit_cost: number
  current_unit_cost: number
  received_at: string
  batch_item: {
    id: string
    batch: { id: string; batch_number: string; status: string } | null
  } | null
}

type MovementRow = {
  id: string
  movement_type: string
  quantity_change: number
  damaged_quantity_change: number
  under_repair_quantity_change: number
  reference_type: string | null
  reference_id: string | null
  reason: string | null
  created_at: string
  variant: {
    id: string
    sku: string
    product: { id: string; name: string } | null
    size: { id: string; name: string } | null
    color: { id: string; name: string; hex_code: string | null } | null
  } | null
}

type GroupedMovement =
  | {
      kind: 'batch_received'
      key: string
      created_at: string
      productName: string
      reason: string
      totalQuantity: number
      items: MovementRow[]
    }
  | {
      kind: 'single'
      key: string
      item: MovementRow
    }

function MovementFilterDropdown({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const options = [
    { value: 'StockReceived', label: 'Stock received' },
    { value: 'ManualIncrease', label: 'Manual increase' },
    { value: 'ManualDecrease', label: 'Manual decrease' },
    { value: 'MarkedDamaged', label: 'Marked damaged' },
    { value: 'RestoredFromDamaged', label: 'Restored from damaged' },
    { value: 'MarkedUnderRepair', label: 'Marked under repair' },
    { value: 'RestoredFromRepair', label: 'Restored from repair' },
    { value: 'SaleShipped', label: 'Sale shipped' },
    { value: 'DirectSale', label: 'Direct sale' },
  ]
  const placeholder = 'All movement types'
  const selectedLabel = options.find((option) => option.value === value)?.label ?? placeholder

  useEffect(() => {
    if (!open) return
    function closeOnOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [open])

  return (
    <div ref={rootRef} className="relative w-full sm:w-72">
      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[#6D0B1E]/65">Movement type</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}
        className={['flex h-12 w-full items-center justify-between gap-3 rounded-2xl border px-4 text-left text-sm font-normal outline-none transition focus-visible:ring-2 focus-visible:ring-[#6D0B1E]/20', open
          ? 'border-[#6D0B1E] bg-white text-[#480512] shadow-[0_0_0_3px_rgba(109,11,30,0.08)]'
          : 'border-[#6D0B1E]/15 bg-[#FAF7F8] text-[#2A040C] hover:border-[#6D0B1E]/35 hover:bg-white'].join(' ')}
      >
        <span className="min-w-0 truncate">{selectedLabel}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={['h-4 w-4 shrink-0 text-[#6D0B1E] transition-transform', open ? 'rotate-180' : ''].join(' ')}>
          <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-[#6D0B1E]/15 bg-white p-1.5 shadow-[0_16px_40px_rgba(42,4,12,0.18)]">
          <div role="listbox" aria-label="Movement type" className="space-y-1">
            {[{ value: '', label: placeholder }, ...options].map((option) => {
              const active = option.value === value
              return (
                <button
                  key={option.value || '__all__'}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(option.value); setOpen(false) }}
                  className={['flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition', active
                    ? 'bg-[#6D0B1E] font-semibold text-white'
                    : 'text-[#3D0612] hover:bg-[#F6EEF0] focus-visible:bg-[#F6EEF0] focus-visible:outline-none'].join(' ')}
                >
                  <span className="truncate">{option.label}</span>
                  {active && <span aria-hidden="true">✓</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

const ACTION_LABELS: Record<(typeof ADJUSTMENT_ACTIONS)[number], string> = {
  ManualIncrease: 'Manual Increase (+)',
  ManualDecrease: 'Manual Decrease (−)',
  MarkedDamaged: 'Mark as Damaged',
  RestoredFromDamaged: 'Restore from Damaged',
  MarkedUnderRepair: 'Mark Under Repair',
  RestoredFromRepair: 'Restore from Repair',
}

export default function InventoryManager() {
  const [tab, setTab] = useState<'overview' | 'movements'>('overview')
  const [items, setItems] = useState<InventoryRow[]>([])
  const [summary, setSummary] = useState<InventorySummary>({
    on_hand_quantity: 0,
    available_quantity: 0,
    damaged_quantity: 0,
    under_repair_quantity: 0,
    variant_count: 0,
  })
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Product variants modal state
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    null
  )
  const [expandedSizeGroups, setExpandedSizeGroups] = useState<Record<string, boolean>>({})
  const [stockGroupBy, setStockGroupBy] = useState<'size' | 'color'>('size')

  // Movements state
  const [movements, setMovements] = useState<MovementRow[]>([])
  const [movementFilter, setMovementFilter] = useState('')
  const [loadingMovements, setLoadingMovements] = useState(false)
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>(
    {}
  )

  // Layers & Adjust modal state
  const [selectedVariant, setSelectedVariant] = useState<InventoryRow | null>(
    null
  )
  const [layers, setLayers] = useState<StockLayer[]>([])
  const [loadingLayers, setLoadingLayers] = useState(false)
  const [selectedLayerId, setSelectedLayerId] = useState('')
  const [action, setAction] =
    useState<(typeof ADJUSTMENT_ACTIONS)[number]>('ManualIncrease')
  const [quantity, setQuantity] = useState('1')
  const [reason, setReason] = useState('')
  const [adjusting, setAdjusting] = useState(false)
  const [adjustError, setAdjustError] = useState('')
  const [adjustSuccess, setAdjustSuccess] = useState('')

  const fetchInventory = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ limit: '100' })
      if (search.trim()) params.set('search', search.trim())

      const res = await fetch(`/api/inventory?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: { items: InventoryRow[]; summary: InventorySummary }
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success || !json.data) {
        setError(getReadableApiError(json.error, 'Unable to load inventory.'))
        return
      }

      setItems(json.data.items)
      setSummary(json.data.summary)
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }, [search])

  const fetchMovements = useCallback(async () => {
    setLoadingMovements(true)
    try {
      const params = new URLSearchParams({ limit: '100' })
      if (movementFilter) params.set('movement_type', movementFilter)

      const res = await fetch(`/api/inventory/movements?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: MovementRow[]
        error?: ApiErrorPayload
      }

      if (res.ok && json.success) {
        setMovements(json.data ?? [])
      }
    } finally {
      setLoadingMovements(false)
    }
  }, [movementFilter])

  useEffect(() => {
    let cancelled = false

    async function load() {
      const params = new URLSearchParams({ limit: '100' })
      if (search.trim()) params.set('search', search.trim())

      try {
        const res = await fetch(`/api/inventory?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: { items: InventoryRow[]; summary: InventorySummary }
          error?: ApiErrorPayload
        }

        if (cancelled) return

        if (!res.ok || !json.success || !json.data) {
          setError(
            getReadableApiError(json.error, 'Unable to load inventory.')
          )
          return
        }

        setError('')
        setItems(json.data.items)
        setSummary(json.data.summary)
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
  }, [search])

  useEffect(() => {
    if (tab !== 'movements') return
    let cancelled = false

    async function loadMovements() {
      const params = new URLSearchParams({ limit: '100' })
      if (movementFilter) params.set('movement_type', movementFilter)

      try {
        const res = await fetch(
          `/api/inventory/movements?${params.toString()}`,
          { cache: 'no-store' }
        )
        const json = (await res.json()) as {
          success: boolean
          data?: MovementRow[]
        }
        if (!cancelled && res.ok && json.success) {
          setMovements(json.data ?? [])
        }
      } finally {
        if (!cancelled) setLoadingMovements(false)
      }
    }

    loadMovements()
    return () => {
      cancelled = true
    }
  }, [movementFilter, tab])

  // Group inventory rows by Product for the Product Cards view
  const productGroups = useMemo<ProductInventoryGroup[]>(() => {
    const map = new Map<string, ProductInventoryGroup>()
    for (const row of items) {
      const pid = row.variant.product.id
      let group = map.get(pid)
      if (!group) {
        group = {
          product: row.variant.product,
          on_hand_quantity: 0,
          available_quantity: 0,
          damaged_quantity: 0,
          under_repair_quantity: 0,
          variants: [],
        }
        map.set(pid, group)
      }
      group.on_hand_quantity += row.on_hand_quantity ?? 0
      group.available_quantity += row.available_quantity ?? 0
      group.damaged_quantity += row.damaged_quantity ?? 0
      group.under_repair_quantity += row.under_repair_quantity ?? 0
      group.variants.push(row)
    }
    return Array.from(map.values()).map((group) => ({
      ...group,
      variants: [...group.variants].sort((a, b) =>
        compareSizeNames(
          a.variant.size?.name ?? '',
          b.variant.size?.name ?? ''
        )
      ),
    }))
  }, [items])

  const selectedProductGroup = useMemo(
    () =>
      selectedProductId
        ? productGroups.find((g) => g.product.id === selectedProductId) ?? null
        : null,
    [productGroups, selectedProductId]
  )

  const totalInventoryValue = useMemo(
    () =>
      productGroups.reduce(
        (total, group) =>
          total +
          Number(group.product.default_selling_price) * group.available_quantity,
        0
      ),
    [productGroups]
  )

  const selectedProductVariantsByGroup = useMemo(() => {
    if (!selectedProductGroup) return []
    const groups = new Map<string, InventoryRow[]>()
    for (const variant of selectedProductGroup.variants) {
      const groupName = stockGroupBy === 'size'
        ? variant.variant.size?.name ?? 'Other sizes'
        : variant.variant.color?.name ?? 'Other colors'
      const group = groups.get(groupName) ?? []
      group.push(variant)
      groups.set(groupName, group)
    }
    return [...groups.entries()]
      .map(([groupName, variants]) => [
        groupName,
        [...variants].sort((a, b) =>
          stockGroupBy === 'size'
            ? (a.variant.color?.name ?? '').localeCompare(b.variant.color?.name ?? '')
            : compareSizeNames(a.variant.size?.name ?? '', b.variant.size?.name ?? '')
        ),
      ] as [string, InventoryRow[]])
      .sort(([a], [b]) => stockGroupBy === 'size' ? compareSizeNames(a, b) : a.localeCompare(b))
  }, [selectedProductGroup, stockGroupBy])

  // Group StockReceived movements by reference_id (batch) into a single expandable entry
  const groupedMovements = useMemo<GroupedMovement[]>(() => {
    const result: GroupedMovement[] = []
    const batchMap = new Map<
      string,
      Extract<GroupedMovement, { kind: 'batch_received' }>
    >()

    for (const m of movements) {
      if (m.movement_type === 'StockReceived' && m.reference_id) {
        const key = `batch:${m.reference_id}`
        let existing = batchMap.get(key)
        if (!existing) {
          existing = {
            kind: 'batch_received',
            key,
            created_at: m.created_at,
            productName: m.variant?.product?.name ?? 'Product Batch',
            reason: m.reason || 'Stock batch received',
            totalQuantity: 0,
            items: [],
          }
          batchMap.set(key, existing)
          result.push(existing)
        }
        existing.totalQuantity += m.quantity_change
        existing.items.push(m)
      } else {
        result.push({ kind: 'single', key: m.id, item: m })
      }
    }

    return result
  }, [movements])

  async function openLayersModal(row: InventoryRow) {
    setSelectedVariant(row)
    setLayers([])
    setSelectedLayerId('')
    setAdjustError('')
    setAdjustSuccess('')
    setQuantity('1')
    setReason('')
    setLoadingLayers(true)

    try {
      const res = await fetch(`/api/inventory/${row.product_variant_id}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: { layers: StockLayer[] }
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success || !json.data) {
        setAdjustError(
          getReadableApiError(json.error, 'Unable to load stock layers.')
        )
        return
      }

      const loadedLayers = json.data.layers
      setLayers(loadedLayers)
      if (loadedLayers.length > 0) {
        setSelectedLayerId(loadedLayers[0].id)
      }
    } catch {
      setAdjustError('Unable to reach the server.')
    } finally {
      setLoadingLayers(false)
    }
  }

  async function handleAdjustSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedVariant || !selectedLayerId) return

    setAdjustError('')
    setAdjustSuccess('')

    const qty = Number(quantity)
    if (!Number.isInteger(qty) || qty <= 0) {
      setAdjustError('Quantity must be a whole number greater than 0.')
      return
    }

    if (action === 'ManualDecrease' && !reason.trim()) {
      setAdjustError('A reason is required for manual stock reductions.')
      return
    }

    setAdjusting(true)
    try {
      const res = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stock_layer_id: selectedLayerId,
          action,
          quantity: qty,
          reason: reason.trim() || null,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setAdjustError(
          getReadableApiError(json.error, 'Unable to adjust inventory.')
        )
        return
      }

      setAdjustSuccess('Inventory adjustment recorded.')
      setReason('')
      await Promise.all([
        openLayersModal(selectedVariant),
        fetchInventory(),
        tab === 'movements' ? fetchMovements() : Promise.resolve(),
      ])
    } catch {
      setAdjustError('Unable to reach the server.')
    } finally {
      setAdjusting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2A040C]">
            Inventory
          </h1>
          <p className="mt-1 text-sm text-[#6D0B1E]/70">
            Select a product to inspect variant quantities, FIFO layers, and
            stock adjustments.
          </p>
        </div>

        <div className="inline-flex self-start rounded-xl border border-[#6D0B1E]/15 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              tab === 'overview'
                ? 'bg-[#6D0B1E] text-white'
                : 'text-[#6D0B1E] hover:bg-[#FAF7F8]'
            }`}
          >
            Products Stock
          </button>
          <button
            type="button"
            onClick={() => {
              setLoadingMovements(true)
              setTab('movements')
            }}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              tab === 'movements'
                ? 'bg-[#6D0B1E] text-white'
                : 'text-[#6D0B1E] hover:bg-[#FAF7F8]'
            }`}
          >
            Movement History
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">On Hand</p>
          <p className="mt-1 text-2xl font-bold text-[#2A040C]">
            {summary.on_hand_quantity}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/25 bg-[#6D0B1E] p-4 text-white shadow-xs">
          <p className="text-xs font-medium text-rose-200">Available</p>
          <p className="mt-1 text-2xl font-bold">
            {summary.available_quantity}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">Damaged</p>
          <p className="mt-1 text-2xl font-bold text-red-700">
            {summary.damaged_quantity}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">Under Repair</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {summary.under_repair_quantity}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/20 bg-[#F7F0F2] p-4 shadow-xs">
          <p className="text-xs font-medium text-[#6D0B1E]/70">Inventory Value</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#6D0B1E]">
            {totalInventoryValue.toFixed(2)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#2A040C]/50">
            Available stock at selling price
          </p>
        </div>
      </div>

      {tab === 'overview' ? (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#2A040C]">Product stock</h2>
              <p className="mt-0.5 text-xs text-[#2A040C]/55">
                {productGroups.length} {productGroups.length === 1 ? 'product' : 'products'} with stock
              </p>
            </div>
            <div className="relative w-full sm:max-w-sm">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6D0B1E]/55"
              >
                <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product, SKU, size, or color"
                aria-label="Search inventory"
                className="w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] py-2.5 pr-3 pl-9 text-sm text-[#2A040C] outline-none transition focus:border-[#6D0B1E] focus:bg-white"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-12 text-center text-sm text-[#6D0B1E]/70">
              Loading inventory...
            </div>
          ) : productGroups.length === 0 ? (
            <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-12 text-center">
              <p className="text-sm font-medium text-[#2A040C]">
                {search.trim() ? 'No matching product stock' : 'No inventory balances yet'}
              </p>
              <p className="mt-1 text-xs text-[#6D0B1E]/65">
                {search.trim()
                  ? 'Try a different product name, SKU, size, or color.'
                  : 'Confirm a stock batch in the Stock page to receive inventory.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {productGroups.map((group) => (
                <button
                  key={group.product.id}
                  type="button"
                  onClick={() => setSelectedProductId(group.product.id)}
                  className="group overflow-hidden rounded-2xl border border-[#6D0B1E]/12 bg-white text-left shadow-xs transition hover:border-[#6D0B1E]/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D0B1E]"
                >
                  <div className="flex items-center gap-3.5 p-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#F6EEF0] to-[#E5CFD5]">
                      {group.product.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={group.product.image_url}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs font-bold tracking-widest text-[#6D0B1E]/50">
                          V
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-bold text-[#2A040C] group-hover:text-[#6D0B1E]">
                        {group.product.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#2A040C]/55">
                        {group.variants.length} stocked variant{group.variants.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-2xl font-bold leading-none text-[#6D0B1E]">
                        {group.available_quantity}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-[#6D0B1E]/65">
                        Available
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-[#6D0B1E]/10 bg-[#F7F0F2]/70 px-4 py-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6D0B1E]/70">
                        Inventory value
                      </p>
                      <p className="text-[10px] text-[#2A040C]/50">
                        Available stock × default selling price
                      </p>
                    </div>
                    <p className="shrink-0 text-[13px] font-bold tabular-nums text-[#6D0B1E]">
                      {(Number(group.product.default_selling_price) * group.available_quantity).toFixed(2)}
                    </p>
                  </div>

                  <div className="grid grid-cols-4 border-t border-[#6D0B1E]/10 bg-[#FCFAFA]">
                    {[
                      { label: 'On hand', value: group.on_hand_quantity, style: 'text-[#2A040C]' },
                      { label: 'Available', value: group.available_quantity, style: 'text-[#6D0B1E]' },
                      { label: 'Damaged', value: group.damaged_quantity, style: 'text-red-700' },
                      { label: 'Repair', value: group.under_repair_quantity, style: 'text-amber-700' },
                    ].map((metric) => (
                      <div key={metric.label} className="border-r border-[#6D0B1E]/8 px-2 py-3 text-center last:border-r-0">
                        <p className={`text-base font-bold ${metric.style}`}>{metric.value}</p>
                        <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#2A040C]/45 sm:text-[10px]">
                          {metric.label}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5 text-[11px] font-semibold text-[#6D0B1E]/75">
                    <span>View size and color breakdown</span>
                    <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Responsive Movement History */
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-xs">
            <MovementFilterDropdown value={movementFilter} onChange={setMovementFilter} />
          </div>

          <div className="space-y-3">
            {loadingMovements ? (
              <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
                Loading movements...
              </div>
            ) : groupedMovements.length === 0 ? (
              <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-10 text-center text-sm text-[#2A040C]/60">
                No inventory movements recorded yet.
              </div>
            ) : (
              groupedMovements.map((entry) => {
                if (entry.kind === 'batch_received') {
                  const isOpen = !!expandedBatches[entry.key]
                  return (
                    <div
                      key={entry.key}
                      className="overflow-hidden rounded-2xl border border-[#6D0B1E]/15 bg-white shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBatches((prev) => ({
                            ...prev,
                            [entry.key]: !prev[entry.key],
                          }))
                        }
                        className="flex w-full flex-col gap-3 p-4 text-left transition hover:bg-[#FAF7F8] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            StockReceived
                          </span>
                          <span className="text-sm font-bold text-[#2A040C]">
                            {entry.productName}
                          </span>
                          <span className="text-xs text-[#2A040C]/65">
                            — {entry.reason}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-4 sm:justify-end">
                          <div className="flex items-center gap-3">
                            <span className="rounded-lg bg-[#6D0B1E]/10 px-2.5 py-1 font-mono text-xs font-bold text-[#6D0B1E]">
                              +{entry.totalQuantity} pcs ({entry.items.length}{' '}
                              variants)
                            </span>
                            <span className="text-xs text-[#2A040C]/50">
                              {new Date(entry.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-[#6D0B1E]">
                            {isOpen ? 'Hide ▲' : 'Details ▼'}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#6D0B1E]/10 bg-[#FAF7F8] p-4">
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6D0B1E]/75">
                            Received Variant Breakdown
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {entry.items.map((sub) => (
                              <div
                                key={sub.id}
                                className="flex items-center justify-between rounded-xl border border-[#6D0B1E]/10 bg-white px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 font-semibold text-[#2A040C]">
                                    <span>{sub.variant?.size?.name ?? '—'}</span>
                                    <span>/</span>
                                    <span
                                      className="h-2.5 w-2.5 rounded-full border border-black/15"
                                      style={{
                                        backgroundColor:
                                          sub.variant?.color?.hex_code ??
                                          '#e2e8f0',
                                      }}
                                    />
                                    <span className="truncate">
                                      {sub.variant?.color?.name ?? '—'}
                                    </span>
                                  </div>
                                  <p className="truncate font-mono text-[10px] text-[#2A040C]/50">
                                    {sub.variant?.sku}
                                  </p>
                                </div>
                                <span className="font-mono font-bold text-emerald-700">
                                  +{sub.quantity_change}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                }

                const m = entry.item
                return (
                  <div
                    key={entry.key}
                    className="flex flex-col gap-3 rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#6D0B1E]/10 px-2.5 py-0.5 text-xs font-semibold text-[#6D0B1E]">
                          {m.movement_type}
                        </span>
                        <span className="text-sm font-semibold text-[#2A040C]">
                          {m.variant?.product?.name ?? '—'} (
                          {m.variant?.size?.name ?? '—'} /{' '}
                          {m.variant?.color?.name ?? '—'})
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-[#2A040C]/50">
                        {m.variant?.sku}
                        {m.reason ? ` • ${m.reason}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {m.quantity_change !== 0 && (
                        <span className="rounded-lg bg-[#FAF7F8] px-2.5 py-1 font-mono font-bold text-[#2A040C]">
                          Qty:{' '}
                          {m.quantity_change > 0
                            ? `+${m.quantity_change}`
                            : m.quantity_change}
                        </span>
                      )}
                      {m.damaged_quantity_change !== 0 && (
                        <span className="rounded-lg bg-red-50 px-2.5 py-1 font-mono font-bold text-red-700">
                          Damaged:{' '}
                          {m.damaged_quantity_change > 0
                            ? `+${m.damaged_quantity_change}`
                            : m.damaged_quantity_change}
                        </span>
                      )}
                      {m.under_repair_quantity_change !== 0 && (
                        <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-mono font-bold text-amber-700">
                          Repair:{' '}
                          {m.under_repair_quantity_change > 0
                            ? `+${m.under_repair_quantity_change}`
                            : m.under_repair_quantity_change}
                        </span>
                      )}
                      <span className="text-[#2A040C]/50">
                        {new Date(m.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {/* Product Variants Modal */}
      {selectedProductGroup && !selectedVariant && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#2A040C]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-product-title"
        >
          <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-[#6D0B1E]/20 bg-[#FCFAFA] shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/15 bg-gradient-to-r from-[#540817] to-[#6D0B1E] px-5 py-4 text-white sm:px-7">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-200/80">
                  Product stock breakdown
                </p>
                <h2 id="inventory-product-title" className="mt-1 truncate text-lg font-bold sm:text-xl">
                  {selectedProductGroup.product.name}
                </h2>
                <p className="mt-0.5 text-xs text-white/70">
                  {selectedProductGroup.variants.length} stocked variant{selectedProductGroup.variants.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductId(null)}
                aria-label="Close product stock details"
                className="ml-3 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-lg text-white transition hover:bg-white/20"
              >
                ✕
              </button>
            </div>

            <div className="space-y-6 p-4 sm:p-7">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { label: 'On hand', value: selectedProductGroup.on_hand_quantity, color: 'text-[#2A040C]', bg: 'bg-white' },
                  { label: 'Available to sell', value: selectedProductGroup.available_quantity, color: 'text-white', bg: 'bg-[#6D0B1E]' },
                  { label: 'Damaged', value: selectedProductGroup.damaged_quantity, color: 'text-red-700', bg: 'bg-white' },
                  { label: 'Under repair', value: selectedProductGroup.under_repair_quantity, color: 'text-amber-700', bg: 'bg-white' },
                ].map((metric) => (
                  <div key={metric.label} className={`rounded-2xl border border-[#6D0B1E]/10 p-4 ${metric.bg}`}>
                    <p className={`text-[10px] font-semibold uppercase tracking-wide ${metric.color} opacity-75`}>
                      {metric.label}
                    </p>
                    <p className={`mt-1 text-2xl font-bold ${metric.color}`}>
                      {metric.value}
                    </p>
                    <p className={`text-[10px] ${metric.color} opacity-65`}>pieces</p>
                  </div>
                ))}
              </div>

              <section className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#2A040C]">Stock by size and color</h3>
                    <p className="mt-0.5 text-xs text-[#2A040C]/55">
                      Available stock excludes damaged and repair quantities.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-[#2A040C]/55">Group by</span>
                    <div className="inline-flex rounded-xl border border-[#6D0B1E]/15 bg-white p-1">
                      {(['size', 'color'] as const).map((grouping) => (
                        <button
                          key={grouping}
                          type="button"
                          aria-pressed={stockGroupBy === grouping}
                          onClick={() => setStockGroupBy(grouping)}
                          className={['rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition', stockGroupBy === grouping ? 'bg-[#6D0B1E] text-white' : 'text-[#6D0B1E] hover:bg-[#FAF7F8]'].join(' ')}
                        >
                          {grouping}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  {selectedProductVariantsByGroup.map(([groupName, variants]) => {
                    const groupKey = stockGroupBy + ':' + groupName
                    const expanded = expandedSizeGroups[groupKey] ?? false
                    const sizeAvailable = variants.reduce((sum, variant) => sum + variant.available_quantity, 0)
                    return (
                    <section key={groupKey} className="overflow-hidden rounded-2xl border border-[#6D0B1E]/12 bg-white">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedSizeGroups((current) => ({ ...current, [groupKey]: !expanded }))}
                        className="flex w-full items-center justify-between gap-3 bg-[#F7F0F2] px-4 py-3 text-left transition hover:bg-[#F1E5E8]"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span aria-hidden="true" className="text-xs text-[#6D0B1E]">{expanded ? '⌄' : '›'}</span>
                          {stockGroupBy === 'color' && <span className="h-4 w-4 shrink-0 rounded-full border border-black/15" style={{ backgroundColor: variants[0]?.variant.color?.hex_code ?? '#e2e8f0' }} />}
                          <span className="text-sm font-bold text-[#2A040C]">{stockGroupBy === 'size' ? 'Size ' + groupName : groupName}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-[#2A040C]/55">
                          {variants.length} {stockGroupBy === 'size' ? 'color' : 'size'}{variants.length === 1 ? '' : 's'} · {sizeAvailable} available
                        </span>
                      </button>
                      {expanded && <div className="space-y-2 border-t border-[#6D0B1E]/10 p-3">
                        {variants.map((v) => (
                          <div key={v.id} className="rounded-xl border border-[#6D0B1E]/10 p-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                {stockGroupBy === 'size' && <span className="h-4 w-4 shrink-0 rounded-full border border-black/15" style={{ backgroundColor: v.variant.color?.hex_code ?? '#e2e8f0' }} />}
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-[#2A040C]">{stockGroupBy === 'size' ? v.variant.color?.name ?? 'No color' : 'Size ' + (v.variant.size?.name ?? 'Other sizes')}</p>
                                  <p className="truncate font-mono text-[10px] text-[#2A040C]/45">{v.variant.sku}</p>
                                </div>
                              </div>
                              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${v.available_quantity > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                {v.available_quantity > 0 ? 'In stock' : 'No available stock'}
                              </span>
                            </div>
                            <div className="mt-3 grid grid-cols-4 divide-x divide-[#6D0B1E]/10 rounded-lg bg-[#FCFAFA] py-2 text-center">
                              {[
                                { label: 'On hand', value: v.on_hand_quantity, color: 'text-[#2A040C]' },
                                { label: 'Available', value: v.available_quantity, color: 'text-[#6D0B1E]' },
                                { label: 'Damaged', value: v.damaged_quantity, color: 'text-red-700' },
                                { label: 'Repair', value: v.under_repair_quantity, color: 'text-amber-700' },
                              ].map((metric) => (
                                <div key={metric.label} className="px-1">
                                  <p className={`text-sm font-bold ${metric.color}`}>{metric.value}</p>
                                  <p className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide text-[#2A040C]/45 sm:text-[9px]">{metric.label}</p>
                                </div>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => openLayersModal(v)}
                              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-[#6D0B1E]/15 px-3 py-2 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E] hover:text-white"
                            >
                              View FIFO layers & adjust stock <span aria-hidden="true">→</span>
                            </button>
                          </div>
                        ))}
                      </div>}
                    </section>
                    )
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* FIFO Layers & Adjust Modal */}
      {selectedVariant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A040C]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[#6D0B1E]/20 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#540817] to-[#6D0B1E] px-6 py-4 text-white">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-rose-200/80">
                  FIFO Stock Layers
                </p>
                <h2 className="text-lg font-bold">
                  {selectedVariant.variant.product.name} —{' '}
                  {selectedVariant.variant.size?.name} /{' '}
                  {selectedVariant.variant.color?.name}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedVariant(null)}
                  className="rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20"
                >
                  ← Back
                </button>
              </div>
            </div>

            <div className="space-y-6 p-5 sm:p-6">
              {loadingLayers ? (
                <p className="text-sm text-[#6D0B1E]/70">
                  Loading stock layers...
                </p>
              ) : layers.length === 0 ? (
                <p className="text-sm text-[#2A040C]/60">
                  No stock layers found for this variant.
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-2xl border border-[#6D0B1E]/12">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#6D0B1E]/10 bg-[#FAF7F8] font-semibold uppercase text-[#6D0B1E]/75">
                        <tr>
                          <th className="px-3 py-2.5">Batch</th>
                          <th className="px-3 py-2.5">Received</th>
                          <th className="px-3 py-2.5 text-right">Unit Cost</th>
                          <th className="px-3 py-2.5 text-right">Remaining</th>
                          <th className="px-3 py-2.5 text-right">Damaged</th>
                          <th className="px-3 py-2.5 text-right">Repair</th>
                          <th className="px-3 py-2.5 text-right">Available</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#6D0B1E]/10">
                        {layers.map((layer) => (
                          <tr key={layer.id}>
                            <td className="px-3 py-2.5 font-semibold">
                              {layer.batch_item?.batch?.batch_number ?? '—'}
                            </td>
                            <td className="px-3 py-2.5 text-[#2A040C]/70">
                              {new Date(layer.received_at).toLocaleDateString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {Number(layer.current_unit_cost).toFixed(2)}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {layer.remaining_quantity}
                            </td>
                            <td className="px-3 py-2.5 text-right text-red-700">
                              {layer.damaged_quantity}
                            </td>
                            <td className="px-3 py-2.5 text-right text-amber-700">
                              {layer.under_repair_quantity}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-[#6D0B1E]">
                              {layer.available_quantity}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Adjustment Form */}
                  <form
                    onSubmit={handleAdjustSubmit}
                    className="space-y-4 rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8] p-5"
                  >
                    <h3 className="text-sm font-bold text-[#2A040C]">
                      Adjust Stock Layer
                    </h3>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-[#480512]">
                          Stock Layer
                        </label>
                        <select
                          value={selectedLayerId}
                          onChange={(e) => setSelectedLayerId(e.target.value)}
                          className="w-full rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
                        >
                          {layers.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.batch_item?.batch?.batch_number ?? 'Layer'} (Avail:{' '}
                              {l.available_quantity})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-[#480512]">
                          Action
                        </label>
                        <select
                          value={action}
                          onChange={(e) =>
                            setAction(
                              e.target
                                .value as (typeof ADJUSTMENT_ACTIONS)[number]
                            )
                          }
                          className="w-full rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
                        >
                          {ADJUSTMENT_ACTIONS.map((a) => (
                            <option key={a} value={a}>
                              {ACTION_LABELS[a]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-[#480512]">
                          Quantity
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          className="w-full rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase text-[#480512]">
                        Reason{' '}
                        {action === 'ManualDecrease' && (
                          <span className="text-red-500">*</span>
                        )}
                      </label>
                      <input
                        type="text"
                        required={action === 'ManualDecrease'}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason for adjustment..."
                        className="w-full rounded-xl border border-[#6D0B1E]/20 bg-white px-3.5 py-2 text-xs outline-none"
                      />
                    </div>

                    {adjustError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                      >
                        {adjustError}
                      </div>
                    )}
                    {adjustSuccess && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                        {adjustSuccess}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={adjusting}
                      className="rounded-xl bg-[#6D0B1E] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#530816] disabled:opacity-50"
                    >
                      {adjusting ? 'Applying...' : 'Apply Adjustment'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
