'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import ExchangeItemsManager, { type ExchangeItem } from '@/components/orders/exchange-items-manager'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'

type OrderItem = {
  id: string
  variant_id: string | null
  sku_snapshot: string | null
  item_name: string | null
  quantity: number
  unit_selling_price: number
  unit_cost_expense: number
  item_status: string
  is_stock_deducted: boolean
  return_disposition: string | null
  variant: {
    id: string
    sku: string
    size: { id: string; name: string } | null
    color: { id: string; name: string; hex_code: string | null } | null
  } | null
}

type BostaShipment = {
  id: string
  tracking_number: string
  type: string
  old_type: string | null
  state_code: number | null
  state_value: string | null
  current_cod: number
  original_cod: number
  flex_is_collected: boolean
  flex_amount_to_collect: number
  actual_bosta_fees: number
  estimated_fee_after_vat: number
  deposited_amount: number
  is_wallet_settled: boolean
  cashout_tx_id: string | null
  delivery_attempts: number
  last_exception_reason: string | null
  exchange_items?: ExchangeItem[]
  timeline: Array<{
    value?: string
    code?: number
    done?: boolean
    date?: string
    desc?: string
  }> | null
}

type OrderTransaction = {
  id: string
  source: string
  direction: 'inflow' | 'outflow'
  amount: number
  reference_number: string | null
  status: string
  notes: string | null
  occurred_at: string
}

type OrderDetail = {
  id: string
  order_number: string
  customer_name: string | null
  customer_phone: string | null
  shipping_city: string | null
  shipping_address: string | null
  payment_gateway_type: string
  financial_status: string
  fulfillment_status: string | null
  return_disposition_status: string
  total_order_price: number
  notes: string | null
  items: OrderItem[]
  shipments: BostaShipment[]
  transactions: OrderTransaction[]
  profit_summary: {
    total_revenue_collected: number
    total_refunds: number
    total_logistics_cost: number
    active_cogs: number
    net_profit_loss: number
  }
}

type VariantOption = {
  id: string
  sku: string
  productName: string
  sizeName: string
  colorName: string
}

export default function OrderDetailManager({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [variants, setVariants] = useState<VariantOption[]>([])
  const [selectedVariants, setSelectedVariants] = useState<
    Record<string, string>
  >({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  // Add transaction form
  const [txSource, setTxSource] = useState<'instapay' | 'manual_adjustment'>(
    'instapay'
  )
  const [txDirection, setTxDirection] = useState<'inflow' | 'outflow'>(
    'inflow'
  )
  const [txAmount, setTxAmount] = useState('')
  const [txRef, setTxRef] = useState('')
  const [txNotes, setTxNotes] = useState('')
  const [addingTx, setAddingTx] = useState(false)

  const loadVariants = useCallback(async () => {
    try {
      const res = await fetch('/api/products?limit=100', { cache: 'no-store' })
      const json = (await res.json()) as {
        success: boolean
        data?: Array<{ id: string; name: string }>
      }
      if (!res.ok || !json.success || !json.data) return

      const all: VariantOption[] = []
      await Promise.all(
        json.data.map(async (p) => {
          const vRes = await fetch(`/api/products/${p.id}/variants`, {
            cache: 'no-store',
          })
          const vJson = (await vRes.json()) as {
            success: boolean
            data?: Array<{
              id: string
              sku: string
              size: { name: string } | null
              color: { name: string } | null
            }>
          }
          if (vRes.ok && vJson.success && vJson.data) {
            for (const v of vJson.data) {
              all.push({
                id: v.id,
                sku: v.sku,
                productName: p.name,
                sizeName: v.size?.name ?? '—',
                colorName: v.color?.name ?? '—',
              })
            }
          }
        })
      )
      setVariants(all)
    } catch {
      // non-fatal
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await fetch(`/api/orders/${orderId}`, { cache: 'no-store' })
        const json = (await res.json()) as {
          success: boolean
          data?: OrderDetail
          error?: ApiErrorPayload
        }
        if (cancelled) return
        if (!res.ok || !json.success || !json.data) {
          setError(getReadableApiError(json.error, 'Unable to load order.'))
          return
        }
        setOrder(json.data)
        if (json.data.items.some((i) => !i.variant_id)) {
          loadVariants()
        }
      } catch {
        if (!cancelled) setError('Unable to reach the server.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [loadVariants, orderId])

  async function handleAssignVariant(itemId: string, deductStock: boolean) {
    const variantId = selectedVariants[itemId]
    if (!variantId) {
      setActionErr('Please select a variant first.')
      return
    }
    setBusyId(itemId)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/orders/${orderId}/items/${itemId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variant_id: variantId,
          deduct_stock: deductStock,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: OrderDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(getReadableApiError(json.error, 'Unable to assign variant.'))
        return
      }
      setOrder(json.data)
      setActionMsg(
        deductStock
          ? 'Variant assigned and FIFO stock deducted.'
          : 'Variant assigned.'
      )
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleReturnDisposition(
    itemId: string,
    disposition: 'restocked' | 'damaged' | 'under_repair'
  ) {
    setBusyId(itemId)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(
        `/api/orders/${orderId}/items/${itemId}/return-disposition`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ disposition }),
        }
      )
      const json = (await res.json()) as {
        success: boolean
        data?: OrderDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to resolve return disposition.')
        )
        return
      }
      setOrder(json.data)
      setActionMsg(`Return disposition resolved as "${disposition}".`)
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault()
    const amount = Number(txAmount)
    if (!amount || amount <= 0) {
      setActionErr('Transaction amount must be greater than 0.')
      return
    }
    setAddingTx(true)
    setActionErr('')
    setActionMsg('')
    try {
      const res = await fetch(`/api/orders/${orderId}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: txSource,
          direction: txDirection,
          amount,
          reference_number: txRef.trim() || null,
          notes: txNotes.trim() || null,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: OrderDetail
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success || !json.data) {
        setActionErr(
          getReadableApiError(json.error, 'Unable to record transaction.')
        )
        return
      }
      setOrder(json.data)
      setTxAmount('')
      setTxRef('')
      setTxNotes('')
      setActionMsg('Ledger transaction recorded.')
    } catch {
      setActionErr('Unable to reach the server.')
    } finally {
      setAddingTx(false)
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
        Loading order details...
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/orders"
          className="text-sm font-medium text-[#6D0B1E] hover:underline"
        >
          ← Back to Orders
        </Link>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error || 'Order not found.'}
        </div>
      </div>
    )
  }

  const net = Number(order.profit_summary.net_profit_loss ?? 0)
  const hasExchange = order.shipments.some((shipment) => shipment.type === 'EXCHANGE')
  const exchangeOnly = hasExchange && !order.shipments.some((shipment) => shipment.type === 'SEND')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/dashboard/orders"
            className="text-xs font-semibold text-[#6D0B1E] hover:underline"
          >
            ← Back to Orders
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#2A040C]">
            Order {order.order_number}
          </h1>
          <p className="text-sm text-[#2A040C]/70">
            {order.customer_name || 'Unknown customer'}
            {order.customer_phone ? ` · ${order.customer_phone}` : ''}
            {order.shipping_city ? ` · ${order.shipping_city}` : ''}
          </p>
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

      {/* Profit & Loss Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-medium text-[#6D0B1E]/70">
            Revenue Collected
          </p>
          <p className="mt-1 text-xl font-bold text-[#2A040C]">
            {Number(order.profit_summary.total_revenue_collected).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-medium text-[#6D0B1E]/70">Refunds</p>
          <p className="mt-1 text-xl font-bold text-[#2A040C]">
            {Number(order.profit_summary.total_refunds).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-medium text-[#6D0B1E]/70">
            Logistics Cost
          </p>
          <p className="mt-1 text-xl font-bold text-[#2A040C]">
            {Number(order.profit_summary.total_logistics_cost).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#6D0B1E]/12 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-medium text-[#6D0B1E]/70">
            Active COGS
          </p>
          <p className="mt-1 text-xl font-bold text-[#2A040C]">
            {Number(order.profit_summary.active_cogs).toFixed(2)}
          </p>
        </div>
        <div
          className={`col-span-2 rounded-2xl p-4 text-white shadow-xs sm:col-span-1 ${
            net >= 0 ? 'bg-emerald-700' : 'bg-[#6D0B1E]'
          }`}
        >
          <p className="text-[11px] font-medium text-white/80">
            Net Profit / Loss
          </p>
          <p className="mt-1 text-xl font-bold">
            {net >= 0 ? `+${net.toFixed(2)}` : net.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Order Items */}
      <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#2A040C]">Order Items</h2>
        <div className="space-y-3">
          {order.items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 rounded-2xl border border-[#6D0B1E]/12 bg-[#FAF7F8] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#2A040C]">
                    {item.item_name || 'Order Item'} × {item.quantity}
                  </p>
                  <p className="text-xs text-[#2A040C]/65">
                    {item.variant
                      ? `${item.variant.size?.name ?? '—'} / ${item.variant.color?.name ?? '—'} (${item.variant.sku})`
                      : `Unassigned variant${item.sku_snapshot ? ` (Bosta ref: ${item.sku_snapshot})` : ''}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#2A040C]">
                    Status: {item.item_status}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#6D0B1E]">
                    COGS: {Number(item.unit_cost_expense).toFixed(2)}
                  </span>
                </div>
              </div>

              {!item.variant_id && !exchangeOnly && (
                <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                  <select
                    value={selectedVariants[item.id] ?? ''}
                    onChange={(e) =>
                      setSelectedVariants((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select product variant...</option>
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.productName} — {v.sizeName} / {v.colorName} ({v.sku})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleAssignVariant(item.id, true)}
                    className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#530816] disabled:opacity-50"
                  >
                    Assign &amp; Deduct FIFO
                  </button>
                </div>
              )}

              {item.return_disposition === 'pending' && item.variant_id && !hasExchange && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#6D0B1E]/10 pt-3">
                  <span className="text-xs font-semibold text-amber-800">
                    Return Disposition Required:
                  </span>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() =>
                      handleReturnDisposition(item.id, 'restocked')
                    }
                    className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Restock (+{item.quantity})
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleReturnDisposition(item.id, 'damaged')}
                    className="rounded-xl bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    Mark Damaged
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() =>
                      handleReturnDisposition(item.id, 'under_repair')
                    }
                    className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Send to Repair
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Bosta Shipments */}
      <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#2A040C]">
          Linked Bosta Shipments ({order.shipments.length})
        </h2>
        <div className="space-y-3">
          {order.shipments.map((s) => (
            <div
              key={s.id}
              className="grid gap-3 rounded-2xl border border-[#6D0B1E]/12 bg-[#FAF7F8] p-4 text-xs sm:grid-cols-4"
            >
              <div>
                <p className="font-bold text-[#2A040C]">
                  {s.type}
                  {s.old_type ? ` (was ${s.old_type})` : ''}
                </p>
                <p className="font-mono text-[#6D0B1E]">{s.tracking_number}</p>
                <p className="mt-1 text-[#2A040C]/65">
                  State: {s.state_value ?? s.state_code}
                </p>
              </div>
              <div>
                <p className="text-[#2A040C]/60">COD / Original COD</p>
                <p className="font-semibold text-[#2A040C]">
                  {Number(s.current_cod).toFixed(2)} /{' '}
                  {Number(s.original_cod).toFixed(2)}
                </p>
                {s.flex_is_collected && (
                  <p className="text-emerald-700">
                    FlexShip: +{Number(s.flex_amount_to_collect).toFixed(2)}
                  </p>
                )}
              </div>
              <div>
                <p className="text-[#2A040C]/60">Bosta Fees (Actual / Est.)</p>
                <p className="font-semibold text-[#2A040C]">
                  {Number(s.actual_bosta_fees).toFixed(2)} /{' '}
                  {Number(s.estimated_fee_after_vat).toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[#2A040C]/60">Wallet Settlement</p>
                <p className="font-semibold text-[#2A040C]">
                  {s.is_wallet_settled
                    ? `Settled (${Number(s.deposited_amount).toFixed(2)})`
                    : 'Pending'}
                </p>
                {s.cashout_tx_id && (
                  <p className="font-mono text-[10px] text-[#2A040C]/60">
                    {s.cashout_tx_id}
                  </p>
                )}
              </div>
              <div className="sm:col-span-4">
                {s.timeline?.length ? (
                  <div className="rounded-xl border border-[#6D0B1E]/10 bg-white p-4 sm:p-5">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#2A040C]">Delivery timeline</p>
                        <p className="mt-0.5 text-[10px] text-[#6D0B1E]/55">Events in Bosta response order</p>
                      </div>
                      <span className="rounded-full bg-[#6D0B1E]/[0.07] px-2.5 py-1 text-[10px] font-semibold text-[#6D0B1E]">{s.timeline.length} events</span>
                    </div>
                    <ol className="space-y-0">
                      {s.timeline.map((event, index) => (
                        <li key={`${s.id}-${event.code ?? 'event'}-${event.date ?? index}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
                          {index < s.timeline!.length - 1 && <span className="absolute left-[5px] top-3 h-full w-px bg-[#6D0B1E]/15" />}
                          <span className={`relative mt-1 h-3 w-3 shrink-0 rounded-full border-2 ${event.done ? 'border-[#6D0B1E] bg-[#6D0B1E]' : 'border-[#6D0B1E]/25 bg-white'}`} />
                          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 sm:flex-row sm:gap-4">
                            <div className="min-w-0">
                              <p className="font-semibold capitalize text-[#2A040C]">{(event.value ?? 'Shipment update').replaceAll('_', ' ')}</p>
                              {event.desc && <p className="mt-0.5 text-[#2A040C]/60">{event.desc}</p>}
                            </div>
                            <time className={`shrink-0 text-[10px] ${event.date ? 'text-[#6D0B1E]/60' : 'font-medium text-amber-700'}`}>{event.date ? new Date(event.date).toLocaleString() : 'Pending'}</time>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#6D0B1E]/15 bg-white/70 p-4">
                    <p className="font-semibold text-[#2A040C]">Delivery timeline</p>
                    <p className="mt-1 text-xs text-[#2A040C]/55">Timeline will appear after the next Bosta sync.</p>
                  </div>
                )}
              </div>
              {s.type === 'EXCHANGE' && <ExchangeItemsManager orderId={orderId} items={s.exchange_items ?? []} variants={variants} returned={s.state_code === 46} onUpdate={(data) => setOrder(data as OrderDetail)} />}
            </div>
          ))}
        </div>
      </section>

      {/* Money Ledger */}
      <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[#2A040C]">
          Money Ledger ({order.transactions.length})
        </h2>

        <form
          onSubmit={handleAddTransaction}
          className="grid gap-2.5 rounded-2xl border border-[#6D0B1E]/12 bg-[#FAF7F8] p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <select
            value={txSource}
            onChange={(e) =>
              setTxSource(e.target.value as 'instapay' | 'manual_adjustment')
            }
            className="rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
          >
            <option value="instapay">InstaPay</option>
            <option value="manual_adjustment">Manual Adjustment</option>
          </select>
          <select
            value={txDirection}
            onChange={(e) =>
              setTxDirection(e.target.value as 'inflow' | 'outflow')
            }
            className="rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
          >
            <option value="inflow">Inflow (+)</option>
            <option value="outflow">Outflow / Refund (−)</option>
          </select>
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            placeholder="Amount"
            value={txAmount}
            onChange={(e) => setTxAmount(e.target.value)}
            className="rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
          />
          <input
            type="text"
            placeholder="Reference number"
            value={txRef}
            onChange={(e) => setTxRef(e.target.value)}
            className="rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
          />
          <input
            type="text"
            placeholder="Notes (optional)"
            value={txNotes}
            onChange={(e) => setTxNotes(e.target.value)}
            className="rounded-xl border border-[#6D0B1E]/20 bg-white px-3 py-2 text-xs outline-none"
          />
          <button
            type="submit"
            disabled={addingTx}
            className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#530816] disabled:opacity-50"
          >
            {addingTx ? 'Saving...' : 'Add Entry'}
          </button>
        </form>

        {order.transactions.length === 0 ? (
          <p className="text-sm text-[#2A040C]/55">
            No ledger entries recorded yet.
          </p>
        ) : (
          <div className="space-y-2">
            {order.transactions.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#6D0B1E]/10 px-4 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      t.direction === 'inflow'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {t.direction === 'inflow' ? '+' : '−'}
                    {Number(t.amount).toFixed(2)}
                  </span>
                  <span className="font-semibold text-[#2A040C]">
                    {t.source}
                  </span>
                  {t.notes && (
                    <span className="text-[11px] text-gray-500">
                      - {t.notes}
                    </span>
                  )}
                </div>
                <span className="text-[#2A040C]/50">
                  {new Date(t.occurred_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
