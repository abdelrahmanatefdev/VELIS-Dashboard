'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'

type SalesItem = {
  id: string
  quantity: number
  item_name: string | null
  sku_snapshot: string | null
  variant: {
    id: string
    sku: string
    product: { name: string } | null
    size: { name: string } | null
    color: { name: string } | null
  } | null
}

type SalesOrder = {
  id: string
  order_number: string
  created_at: string
  type: string
  final_status: 'Delivered' | 'Returned to business'
  revenue: number
  logistic_cost: number
  cogs: number
  profit_loss: number
  items: SalesItem[]
}

type SalesResponse = {
  items: SalesOrder[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

const emptyFilters = { search: '', status: '', type: '', date_from: '', date_to: '' }

function groupVariants(items: SalesItem[]) {
  const grouped = new Map<
    string,
    { key: string; label: string; sku: string | null; quantity: number }
  >()

  for (const item of items) {
    const variant = item.variant
    const key = variant?.id ?? `item-${item.id}`
    const label = variant
      ? [
          variant.product?.name,
          [variant.size?.name, variant.color?.name].filter(Boolean).join(' / '),
        ]
          .filter(Boolean)
          .join(' · ')
      : item.item_name || 'Unassigned variant'
    const existing = grouped.get(key)

    if (existing) {
      existing.quantity += item.quantity
    } else {
      grouped.set(key, {
        key,
        label,
        sku: variant?.sku ?? item.sku_snapshot,
        quantity: item.quantity,
      })
    }
  }

  return [...grouped.values()]
}

const money = new Intl.NumberFormat('en-EG', {
  style: 'currency',
  currency: 'EGP',
  maximumFractionDigits: 2,
})

export default function SalesManager() {
  const [sales, setSales] = useState<SalesOrder[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draftFilters, setDraftFilters] = useState(emptyFilters)
  const [filters, setFilters] = useState(emptyFilters)

  const fetchSales = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' })
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value) })
      const response = await fetch(`/api/sales?${params}`, {
        cache: 'no-store',
      })
      const json = (await response.json()) as {
        success: boolean
        data?: SalesOrder[]
        meta?: SalesResponse['meta']
        error?: ApiErrorPayload
      }

      if (!response.ok || !json.success || !json.data || !json.meta) {
        setError(getReadableApiError(json.error, 'Unable to load sales.'))
        return
      }

      setSales(json.data)
      setTotal(json.meta.total)
      setTotalPages(json.meta.totalPages)
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }, [page, filters])

  useEffect(() => {
    void fetchSales()
  }, [fetchSales])

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#6D0B1E]/65">
          Sales overview
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#2A040C]">
          Sales ledger
        </h1>
        <p className="mt-1 text-sm text-[#6D0B1E]/70">
          Delivered and returned orders with their variants and order-level
          profitability.
        </p>
      </div>

      <form onSubmit={(event) => { event.preventDefault(); setPage(1); setFilters({ ...draftFilters }) }} className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4"><h2 className="text-sm font-semibold text-[#2A040C]">Filter sales</h2><p className="mt-1 text-xs text-[#6D0B1E]/60">Search final orders by status, type, and order date.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="text-xs font-medium text-[#6D0B1E]/75">Order number<input value={draftFilters.search} onChange={(event) => setDraftFilters({ ...draftFilters, search: event.target.value })} placeholder="Search order #" className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
          <label className="text-xs font-medium text-[#6D0B1E]/75">Status<select value={draftFilters.status} onChange={(event) => setDraftFilters({ ...draftFilters, status: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">All statuses</option><option value="delivered">Delivered</option><option value="returned">Returned to business</option></select></label>
          <label className="text-xs font-medium text-[#6D0B1E]/75">Order type<select value={draftFilters.type} onChange={(event) => setDraftFilters({ ...draftFilters, type: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]"><option value="">All types</option><option value="shopify">Shopify Order</option><option value="bosta">Bosta Order</option></select></label>
          <label className="text-xs font-medium text-[#6D0B1E]/75">From date<input type="date" value={draftFilters.date_from} max={draftFilters.date_to || undefined} onChange={(event) => setDraftFilters({ ...draftFilters, date_from: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
          <label className="text-xs font-medium text-[#6D0B1E]/75">To date<input type="date" value={draftFilters.date_to} min={draftFilters.date_from || undefined} onChange={(event) => setDraftFilters({ ...draftFilters, date_to: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-3 text-sm font-normal text-[#2A040C] outline-none focus:border-[#6D0B1E]" /></label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><button type="submit" className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#530816]">Apply filters</button><button type="button" onClick={() => { setDraftFilters(emptyFilters); setFilters({ ...emptyFilters }); setPage(1) }} className="rounded-xl border border-[#6D0B1E]/15 px-4 py-2 text-sm font-medium text-[#6D0B1E] hover:bg-[#FAF7F8]">Clear filters</button></div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-[#6D0B1E]/12 bg-white shadow-xs">
        <div className="flex flex-col gap-1 border-b border-[#6D0B1E]/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-[#2A040C]">
              Final order status
            </h2>
            <p className="text-xs text-[#6D0B1E]/65">
              Delivered or returned to business
            </p>
          </div>
          <span className="text-xs font-medium text-[#6D0B1E]/70">
            {total} {total === 1 ? 'order' : 'orders'}
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#6D0B1E]/70">
            Loading sales...
          </div>
        ) : sales.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#2A040C]">
              No final orders yet
            </p>
            <p className="mt-1 text-xs text-[#6D0B1E]/65">
              Delivered and returned Bosta orders will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
              <thead className="bg-[#FAF7F8] text-[10px] uppercase tracking-[0.12em] text-[#6D0B1E]/70">
                <tr>
                  <th className="px-4 py-3 font-semibold">Order date</th>
                  <th className="px-4 py-3 font-semibold">Product variant</th>
                  <th className="px-4 py-3 text-center font-semibold">Qty</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Order number</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Revenue</th>
                  <th className="px-4 py-3 text-right font-semibold">Logistic cost</th>
                  <th className="px-4 py-3 text-right font-semibold">COGS</th>
                  <th className="px-4 py-3 text-right font-semibold">Profit / loss</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6D0B1E]/8">
                {sales.map((order) => {
                  const variantRows = groupVariants(order.items)
                  const rows = variantRows.length
                    ? variantRows
                    : [{
                        key: 'no-items',
                        label: 'No variant details',
                        sku: null,
                        quantity: 0,
                      }]
                  const delivered = order.final_status === 'Delivered'

                  return rows.map((variant, index) => (
                    <tr
                      key={`${order.id}-${variant.key}`}
                      className={`transition hover:bg-[#FCF8F9] ${index === 0 ? 'border-t-2 border-[#6D0B1E]/12' : ''}`}
                    >
                      {index === 0 && (
                        <>
                          <td rowSpan={rows.length} className="whitespace-nowrap px-4 py-3.5 align-top text-[#2A040C]/75">
                            {new Date(order.created_at).toLocaleDateString('en-GB')}
                          </td>
                        </>
                      )}
                      <td className="max-w-64 px-4 py-3.5">
                        <p className="truncate font-semibold text-[#2A040C]">
                          {variant.label}
                        </p>
                        {variant.sku && (
                          <p className="mt-0.5 font-mono text-[10px] text-[#6D0B1E]/55">
                            {variant.sku}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center font-medium text-[#2A040C]">
                        {variant.quantity || '—'}
                      </td>
                      {index === 0 && (
                        <>
                          <td rowSpan={rows.length} className="whitespace-nowrap px-4 py-3.5 align-top text-[#2A040C]/75">
                            {order.type}
                          </td>
                          <td rowSpan={rows.length} className="whitespace-nowrap px-4 py-3.5 align-top font-semibold text-[#2A040C]">
                            {order.order_number}
                          </td>
                          <td rowSpan={rows.length} className="px-4 py-3.5 align-top">
                            <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold ${delivered ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                              {order.final_status}
                            </span>
                          </td>
                          <td rowSpan={rows.length} className="whitespace-nowrap px-4 py-3.5 text-right align-top font-medium text-[#2A040C]">
                            {money.format(order.revenue)}
                          </td>
                          <td rowSpan={rows.length} className="whitespace-nowrap px-4 py-3.5 text-right align-top text-[#2A040C]/75">
                            {money.format(order.logistic_cost)}
                          </td>
                          <td rowSpan={rows.length} className="whitespace-nowrap px-4 py-3.5 text-right align-top text-[#2A040C]/75">
                            {money.format(order.cogs)}
                          </td>
                          <td rowSpan={rows.length} className={`whitespace-nowrap px-4 py-3.5 text-right align-top font-bold ${order.profit_loss >= 0 ? 'text-emerald-700' : 'text-[#9B1C31]'}`}>
                            {money.format(order.profit_loss)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#6D0B1E]/10 px-4 py-3 sm:px-5">
            <p className="text-xs text-[#6D0B1E]/65">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="rounded-xl border border-[#6D0B1E]/15 px-3.5 py-2 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#FAF7F8] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
                className="rounded-xl bg-[#6D0B1E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#530816] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
