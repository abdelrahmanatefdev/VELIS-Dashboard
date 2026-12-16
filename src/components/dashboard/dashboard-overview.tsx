'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { getReadableApiError } from '@/lib/api/client-error'

type Analytics = {
  totalInventoryPieces: number
  totalPiecesSold: number
  availableStock: number
  inventoryValue: number
  availableStockValue: number
  totalSalesRevenue: number
  grossProfit: number
  netProfit: number
  inProgressOrders: number
  returnedOrders: number
  deliveredOrders: number
  returnRate: number
  damagedPieces: number
  underRepairPieces: number
  monthly: Array<{ label: string; revenue: number; profit: number; orders: number }>
}

const initialData: Analytics = {
  totalInventoryPieces: 0, totalPiecesSold: 0, availableStock: 0,
  inventoryValue: 0, availableStockValue: 0, totalSalesRevenue: 0,
  grossProfit: 0, netProfit: 0, inProgressOrders: 0, returnedOrders: 0,
  deliveredOrders: 0, returnRate: 0, damagedPieces: 0, underRepairPieces: 0,
  monthly: [],
}

function MetricCard({ label, value, hint, accent = false, currency = false }: { label: string; value: number; hint?: string; accent?: boolean; currency?: boolean }) {
  return <article className={`rounded-2xl border p-4 shadow-sm sm:p-5 ${accent ? 'border-[#6D0B1E]/20 bg-[#6D0B1E] text-white' : 'border-[#6D0B1E]/10 bg-white text-[#2A040C]'}`}>
    <p className={`text-xs font-medium ${accent ? 'text-white/70' : 'text-[#6D0B1E]/65'}`}>{label}</p>
    <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-[28px]">{currency ? `EGP ${value.toLocaleString('en-EG', { maximumFractionDigits: 0 })}` : value.toLocaleString()}</p>
    {hint && <p className={`mt-1 text-[11px] ${accent ? 'text-white/60' : 'text-[#6D0B1E]/50'}`}>{hint}</p>}
  </article>
}

export default function DashboardOverview() {
  const [data, setData] = useState<Analytics>(initialData)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/dashboard', { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load dashboard analytics.'))
      setData({ ...initialData, ...json.data })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const maxRevenue = Math.max(...data.monthly.map((month) => month.revenue), 1)
  const completedOrders = data.deliveredOrders + data.returnedOrders
  const deliveredShare = completedOrders ? data.deliveredOrders / completedOrders * 100 : 0

  return <div className="space-y-7 sm:space-y-9">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6D0B1E]/60">VELIS · Brand Studio</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#2A040C] sm:text-4xl">Business overview</h1>
        <p className="mt-2 text-sm text-[#6D0B1E]/70">Inventory, orders, and sales performance at a glance.</p>
      </div>
      <div className="flex gap-2">
        <button onClick={() => void load()} disabled={loading} className="h-10 rounded-xl border border-[#6D0B1E]/15 bg-white px-4 text-sm font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8] disabled:opacity-50">{loading ? 'Updating…' : 'Refresh'}</button>
        <Link href="/dashboard/sales" className="flex h-10 items-center rounded-xl bg-[#6D0B1E] px-4 text-sm font-semibold text-white hover:bg-[#530816]">Sales details</Link>
      </div>
    </header>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><span>{error}</span><button onClick={() => void load()} className="font-semibold underline">Retry</button></div>}

    <section>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-[#2A040C]">Inventory</h2><Link href="/dashboard/inventory" className="text-xs font-semibold text-[#6D0B1E] hover:underline">View inventory →</Link></div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Total inventory pieces" value={data.totalInventoryPieces} hint="Physical pieces on hand" />
        <MetricCard label="Available stock" value={data.availableStock} hint="Ready to sell" accent />
        <MetricCard label="Inventory value" value={data.inventoryValue} hint="On hand × product default price" currency />
        <MetricCard label="Available stock value" value={data.availableStockValue} hint="Available pieces × default price" currency />
        <MetricCard label="Damaged pieces" value={data.damagedPieces} hint="Excluded from available stock" />
        <MetricCard label="Under repair" value={data.underRepairPieces} hint="Not ready to sell" />
        <MetricCard label="Pieces sold" value={data.totalPiecesSold} hint="Active pieces in delivered orders" />
      </div>
    </section>

    <section>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-[#2A040C]">Sales & fulfillment</h2><Link href="/dashboard/orders" className="text-xs font-semibold text-[#6D0B1E] hover:underline">View orders →</Link></div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Sales revenue" value={data.totalSalesRevenue} hint="Delivered orders" currency />
        <MetricCard label="In progress orders" value={data.inProgressOrders} hint="Not in a final delivery state" />
        <MetricCard label="Delivered orders" value={data.deliveredOrders} />
        <MetricCard label="Returned to business" value={data.returnedOrders} />
        <MetricCard label="Return rate" value={data.returnRate} hint="Returns ÷ delivered and returned" />
      </div>
    </section>

    <section>
      <div className="mb-3"><h2 className="text-sm font-semibold text-[#2A040C]">Profit overview</h2><p className="mt-1 text-xs text-[#6D0B1E]/55">Calculated from delivered orders, recorded COGS, Bosta fees, and recorded refunds.</p></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MetricCard label="Gross profit" value={data.grossProfit} hint="Delivered sales revenue − active COGS" accent currency />
        <MetricCard label="Estimated net profit" value={data.netProfit} hint="Gross profit − logistics − recorded refunds" currency />
      </div>
    </section>

    <section className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
      <article className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex items-start justify-between"><div><h2 className="font-semibold text-[#2A040C]">Revenue trend</h2><p className="mt-1 text-xs text-[#6D0B1E]/55">Delivered order revenue by order date · last 6 months</p></div><span className="rounded-full bg-[#6D0B1E]/[0.07] px-2.5 py-1 text-[10px] font-semibold text-[#6D0B1E]">EGP</span></div>
        <div className="mt-7 flex h-48 items-end gap-2 sm:gap-4">
          {data.monthly.map((month) => <div key={month.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
            <span className="text-center text-[9px] tabular-nums text-[#6D0B1E]/60 sm:text-[10px]">{month.revenue ? `${Math.round(month.revenue / 1000)}k` : '—'}</span>
            <div className="flex h-[78%] w-full items-end justify-center rounded-t-md bg-[#FAF7F8]"><div title={`EGP ${month.revenue.toFixed(2)}`} className="w-[68%] min-w-3 rounded-t-md bg-gradient-to-t from-[#6D0B1E] to-[#A83A50] transition-all" style={{ height: `${month.revenue ? Math.max(5, month.revenue / maxRevenue * 100) : 0}%` }} /></div>
            <span className="text-[10px] text-[#6D0B1E]/60">{month.label}</span>
          </div>)}
        </div>
      </article>

      <article className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="font-semibold text-[#2A040C]">Order outcomes</h2><p className="mt-1 text-xs text-[#6D0B1E]/55">Final statuses only</p>
        <div className="mt-5 flex items-center gap-5">
          <div className="grid h-28 w-28 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(#6D0B1E 0 ${deliveredShare}%, #E8BFC7 ${deliveredShare}% 100%)` }}><div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-white text-center"><span className="text-lg font-semibold text-[#2A040C]">{completedOrders}</span><span className="text-[9px] uppercase tracking-wide text-[#6D0B1E]/55">closed</span></div></div>
          <div className="space-y-3 text-xs"><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#6D0B1E]"/><span className="text-[#6D0B1E]/65">Delivered</span><strong className="ml-auto text-[#2A040C]">{data.deliveredOrders}</strong></p><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#E8BFC7]"/><span className="text-[#6D0B1E]/65">Returned</span><strong className="ml-auto text-[#2A040C]">{data.returnedOrders}</strong></p><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#C99A4A]"/><span className="text-[#6D0B1E]/65">In progress</span><strong className="ml-auto text-[#2A040C]">{data.inProgressOrders}</strong></p></div>
        </div>
        <div className="mt-6 rounded-xl bg-[#FAF7F8] p-3"><div className="flex justify-between text-xs"><span className="text-[#6D0B1E]/65">Return rate</span><strong className="text-[#6D0B1E]">{data.returnRate.toFixed(1)}%</strong></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#6D0B1E]/10"><div className="h-full rounded-full bg-[#6D0B1E]" style={{ width: `${Math.min(100, data.returnRate)}%` }} /></div></div>
      </article>
    </section>

    {!loading && !error && data.deliveredOrders === 0 && data.totalInventoryPieces === 0 && <div className="rounded-2xl border border-dashed border-[#6D0B1E]/20 bg-white/70 p-6 text-center text-sm text-[#6D0B1E]/65">Your overview will fill in as you confirm stock batches and sync orders.</div>}
  </div>
}
