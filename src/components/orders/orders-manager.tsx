'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'
import { BOSTA_STATE_CODES } from '@/lib/bosta/states'

type OrderListItem = {
  id: string
  order_number: string
  customer_name: string | null
  customer_phone: string | null
  shipping_city: string | null
  financial_status: string
  fulfillment_status: string | null
  return_disposition_status: 'none' | 'pending' | 'resolved'
  total_order_price: number
  created_at: string
  shipments: Array<{
    id: string
    tracking_number: string
    type: string
    state_code: number | null
    state_value: string | null
  }>
  items: Array<{
    id: string
    variant_id: string | null
    quantity: number
    return_disposition: string | null
  }>
  profit_summary: {
    total_revenue_collected: number
    total_refunds: number
    total_logistics_cost: number
    active_cogs: number
    net_profit_loss: number
  }
}

type FilterOption = { value: string; label: string }

function OrdersFilterDropdown({
  label,
  value,
  placeholder,
  options,
  onChange,
}: {
  label: string
  value: string
  placeholder: string
  options: FilterOption[]
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const selectedLabel =
    options.find((option) => option.value === value)?.label ?? placeholder

  useEffect(() => {
    if (!open) return

    function closeOnOutsideClick(event: MouseEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [open])

  return (
    <div ref={rootRef} className="relative min-w-0">
      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[#6D0B1E]/65">
        {label}
      </span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
        }}
        className={`flex h-12 w-full items-center justify-between gap-3 rounded-2xl border px-4 text-left text-sm font-normal outline-none transition focus-visible:ring-2 focus-visible:ring-[#6D0B1E]/20 ${open
            ? 'border-[#6D0B1E] bg-white text-[#480512] shadow-[0_0_0_3px_rgba(109,11,30,0.08)]'
            : 'border-[#6D0B1E]/15 bg-[#FAF7F8] text-[#2A040C] hover:border-[#6D0B1E]/35 hover:bg-white'
          }`}
      >
        <span className="min-w-0 truncate">{selectedLabel}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className={`h-4 w-4 shrink-0 text-[#6D0B1E] transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-[#6D0B1E]/15 bg-white p-1.5 shadow-[0_16px_40px_rgba(42,4,12,0.18)]">
          <div role="listbox" aria-label={label} className="space-y-1">
            {[{ value: '', label: placeholder }, ...options].map((option) => {
              const active = option.value === value
              return (
                <button
                  key={option.value || '__all__'}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setOpen(false)
                  }}
                  className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition ${active
                      ? 'bg-[#6D0B1E] font-semibold text-white'
                      : 'text-[#3D0612] hover:bg-[#F6EEF0] focus-visible:bg-[#F6EEF0] focus-visible:outline-none'
                    }`}
                >
                  <span className="truncate">{option.label}</span>
                  {active && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      className="h-4 w-4 shrink-0"
                    >
                      <path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default function OrdersManager() {
  const [orders, setOrders] = useState<OrderListItem[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [total, setTotal] = useState(0)
  const pageSize = 25
  const [search, setSearch] = useState('')
  const [dispositionFilter, setDispositionFilter] = useState('')
  const [stateValueFilter, setStateValueFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [syncMessage, setSyncMessage] = useState('')

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
      if (search.trim()) params.set('search', search.trim())
      if (dispositionFilter) {
        params.set('return_disposition_status', dispositionFilter)
      }
      if (stateValueFilter) params.set('state_value', stateValueFilter)
      if (typeFilter) params.set('delivery_type', typeFilter)

      const res = await fetch(`/api/orders?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: OrderListItem[]
        meta?: { total: number; totalPages: number }
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setError(getReadableApiError(json.error, 'Unable to load orders.'))
        return
      }

      setOrders(json.data ?? [])
      setTotal(json.meta?.total ?? 0)
      setTotalPages(json.meta?.totalPages ?? 0)
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }, [page, dispositionFilter, search, stateValueFilter, typeFilter])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
      if (search.trim()) params.set('search', search.trim())
      if (dispositionFilter) {
        params.set('return_disposition_status', dispositionFilter)
      }
      if (stateValueFilter) params.set('state_value', stateValueFilter)
      if (typeFilter) params.set('delivery_type', typeFilter)

      try {
        const res = await fetch(`/api/orders?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: OrderListItem[]
          meta?: { total: number; totalPages: number }
          error?: ApiErrorPayload
        }
        if (cancelled) return
        if (!res.ok || !json.success) {
          setError(getReadableApiError(json.error, 'Unable to load orders.'))
          return
        }
        setError('')
        setOrders(json.data ?? [])
        setTotal(json.meta?.total ?? 0)
        setTotalPages(json.meta?.totalPages ?? 0)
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
  }, [page, dispositionFilter, search, stateValueFilter, typeFilter])

  async function handleSyncFromBosta() {
    setSyncing(true)
    setError('')
    setSyncMessage('')
    try {
      const res = await fetch('/api/bosta/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 180 }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: { totalFound: number; syncedCount: number; failedCount: number }
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setError(getReadableApiError(json.error, 'Unable to sync from Bosta.'))
        return
      }
      setSyncMessage(
        `Synced ${json.data.syncedCount} of ${json.data.totalFound} Bosta deliveries.`
      )
      await fetchOrders()
    } catch {
      setError('Unable to reach the server.')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2A040C]">
            Orders & Profit Ledger
          </h1>
          <p className="mt-1 text-sm text-[#6D0B1E]/70">
            Track Bosta shipments, assign variants, resolve returns, and view
            real-time net profit per order.
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncFromBosta}
          className="self-start rounded-xl bg-[#6D0B1E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#530816] disabled:opacity-50"
        >
          {syncing ? 'Syncing Bosta...' : 'Sync from Bosta'}
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_repeat(3,minmax(150px,200px))]">
        <label className="block min-w-0 sm:col-span-2 lg:col-span-1">
          <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[#6D0B1E]/65">
            Search orders
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Order #, customer name, or phone..."
            className="h-12 w-full min-w-0 rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-4 text-sm text-[#2A040C] outline-none transition placeholder:text-[#6D0B1E]/45 hover:border-[#6D0B1E]/30 focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/10"
          />
        </label>
        <OrdersFilterDropdown
          label="Return status"
          value={dispositionFilter}
          placeholder="All return states"
          options={[
            { value: 'pending', label: 'Pending disposition' },
            { value: 'resolved', label: 'Resolved returns' },
          ]}
          onChange={(value) => { setDispositionFilter(value); setPage(1) }}
        />
        <OrdersFilterDropdown
          label="Bosta state"
          value={stateValueFilter}
          placeholder="All Bosta states"
          options={Object.values(BOSTA_STATE_CODES).map((state) => ({
            value: state.name,
            label: state.name,
          }))}
          onChange={(value) => { setStateValueFilter(value); setPage(1) }}
        />
        <OrdersFilterDropdown
          label="Delivery type"
          value={typeFilter}
          placeholder="All delivery types"
          options={[
            { value: 'SEND', label: 'Send' },
            { value: 'EXCHANGE', label: 'Exchange' },
            { value: 'RTO', label: 'Return to origin' },
            { value: 'CUSTOMER_RETURN_PICKUP', label: 'Customer return pickup' },
            { value: 'SIGN_AND_RETURN', label: 'Sign and return' },
            { value: 'FXF_SEND', label: 'FXF send' },
          ]}
          onChange={(value) => { setTypeFilter(value); setPage(1) }}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      {syncMessage && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {syncMessage}
        </div>
      )}

      {/* Orders List */}
      {loading ? (
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
          Loading orders...
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-12 text-center">
          <p className="text-sm font-medium text-[#2A040C]">No orders yet</p>
          <p className="mt-1 text-xs text-[#6D0B1E]/65">
            Click &ldquo;Sync from Bosta&rdquo; or receive a Bosta webhook to
            populate orders.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {orders.map((order) => {
            const net = Number(order.profit_summary?.net_profit_loss ?? 0)
            const hasUnassigned = order.items.some((i) => !i.variant_id)
            return (
              <Link
                key={order.id}
                href={`/dashboard/orders/${order.id}`}
                className="flex flex-col gap-2.5 rounded-xl border border-[#6D0B1E]/12 bg-white px-4 py-3 shadow-xs transition hover:border-[#6D0B1E]/30 hover:shadow-sm lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-[#2A040C]">
                      {order.order_number}
                    </span>
                    <span className="rounded-full bg-[#6D0B1E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6D0B1E]">
                      {order.fulfillment_status || order.financial_status}
                    </span>
                    {order.return_disposition_status === 'pending' && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        Pending Return Disposition
                      </span>
                    )}
                    {hasUnassigned && (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
                        Needs Variant
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#2A040C]/70">
                    {order.customer_name || 'Unknown customer'}
                    {order.customer_phone ? ` · ${order.customer_phone}` : ''}
                    {order.shipping_city ? ` · ${order.shipping_city}` : ''}
                  </p>

                  {order.shipments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {order.shipments.map((s) => (
                        <span
                          key={s.id}
                          className="rounded-lg border border-[#6D0B1E]/12 bg-[#FAF7F8] px-2 py-0.5 font-mono text-[11px] text-[#2A040C]/75"
                        >
                          {s.type} · {s.tracking_number}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-3 border-t border-[#6D0B1E]/10 pt-2 text-right text-xs lg:border-t-0 lg:pt-0">
                  <div>
                    <p className="text-[10px] uppercase text-[#2A040C]/50">
                      Revenue
                    </p>
                    <p className="font-semibold text-[#2A040C]">
                      {Number(
                        order.profit_summary?.total_revenue_collected ?? 0
                      ).toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#2A040C]/50">
                      Fees
                    </p>
                    <p className="font-semibold text-[#2A040C]">
                      {Number(
                        order.profit_summary?.total_logistics_cost ?? 0
                      ).toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#2A040C]/50">
                      COGS
                    </p>
                    <p className="font-semibold text-[#2A040C]">
                      {Number(order.profit_summary?.active_cogs ?? 0).toFixed(
                        2
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#2A040C]/50">
                      Net P&amp;L
                    </p>
                    <p
                      className={`font-bold ${net >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                    >
                      {net >= 0 ? `+${net.toFixed(2)}` : net.toFixed(2)}
                    </p>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
      {!loading && total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white px-4 py-3">
          <p className="text-xs text-[#6D0B1E]/70">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} orders · Page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-xl border border-[#6D0B1E]/15 px-4 py-2 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-40">Previous</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#530816] disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  )
}
