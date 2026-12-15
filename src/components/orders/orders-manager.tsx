'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'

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

export default function OrdersManager() {
  const [orders, setOrders] = useState<OrderListItem[]>([])
  const [search, setSearch] = useState('')
  const [dispositionFilter, setDispositionFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [syncMessage, setSyncMessage] = useState('')

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ limit: '160' })
      if (search.trim()) params.set('search', search.trim())
      if (dispositionFilter) {
        params.set('return_disposition_status', dispositionFilter)
      }

      const res = await fetch(`/api/orders?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: OrderListItem[]
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setError(getReadableApiError(json.error, 'Unable to load orders.'))
        return
      }

      setOrders(json.data ?? [])
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }, [dispositionFilter, search])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const params = new URLSearchParams({ limit: '160' })
      if (search.trim()) params.set('search', search.trim())
      if (dispositionFilter) {
        params.set('return_disposition_status', dispositionFilter)
      }

      try {
        const res = await fetch(`/api/orders?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: OrderListItem[]
          error?: ApiErrorPayload
        }
        if (cancelled) return
        if (!res.ok || !json.success) {
          setError(getReadableApiError(json.error, 'Unable to load orders.'))
          return
        }
        setError('')
        setOrders(json.data ?? [])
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
  }, [dispositionFilter, search])

  async function handleSyncFromBosta() {
    setSyncing(true)
    setError('')
    setSyncMessage('')
    try {
      const res = await fetch('/api/bosta/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 50 }),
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
      <div className="flex flex-col gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-xs sm:flex-row">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search order #, customer name, or phone..."
          className="flex-1 rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
        />
        <select
          value={dispositionFilter}
          onChange={(e) => setDispositionFilter(e.target.value)}
          className="rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E]"
        >
          <option value="">All return states</option>
          <option value="pending">Pending Return Disposition</option>
          <option value="resolved">Resolved Returns</option>
        </select>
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
        <div className="space-y-3">
          {orders.map((order) => {
            const net = Number(order.profit_summary?.net_profit_loss ?? 0)
            const hasUnassigned = order.items.some((i) => !i.variant_id)
            return (
              <Link
                key={order.id}
                href={`/dashboard/orders/${order.id}`}
                className="flex flex-col gap-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-5 shadow-xs transition hover:border-[#6D0B1E]/30 hover:shadow-sm lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1.5">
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

                <div className="grid grid-cols-4 gap-3 border-t border-[#6D0B1E]/10 pt-3 text-right text-xs lg:border-t-0 lg:pt-0">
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
    </div>
  )
}
