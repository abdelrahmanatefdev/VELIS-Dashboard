'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { getReadableApiError } from '@/lib/api/client-error'
import DateRangePicker from '@/components/ui/date-range-picker'

type Analytics = {
  totalInventoryPieces: number
  totalPiecesSold: number
  availableStock: number
  inventoryValue: number
  availableStockValue: number
  totalSalesRevenue: number
  profitSalesRevenue: number
  deliveredOrdersCogs: number
  grossProfit: number
  netProfit: number
  allOrdersLogisticsCost: number
  operatingExpenses: number
  recordedRefunds: number
  inProgressOrders: number
  returnedOrders: number
  deliveredOrders: number
  returnRate: number
  damagedPieces: number
  underRepairPieces: number
  revenueRecords: Array<{ date: string; revenue: number }>
}

const initialData: Analytics = {
  totalInventoryPieces: 0, totalPiecesSold: 0, availableStock: 0,
  inventoryValue: 0, availableStockValue: 0, totalSalesRevenue: 0,
  profitSalesRevenue: 0,
  deliveredOrdersCogs: 0,
  grossProfit: 0, netProfit: 0, allOrdersLogisticsCost: 0, operatingExpenses: 0,
  recordedRefunds: 0, inProgressOrders: 0, returnedOrders: 0,
  deliveredOrders: 0, returnRate: 0, damagedPieces: 0, underRepairPieces: 0,
  revenueRecords: [],
}

type RevenuePeriod = 'Day' | 'Week' | 'Month' | 'Year' | 'Custom Date Range'

type ChartPoint = { key: string; label: string; fullLabel: string; revenue: number; previousRevenue: number }

function startOfDay(value: Date) { return new Date(value.getFullYear(), value.getMonth(), value.getDate()) }
function dateKey(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` }
function shiftPeriod(date: Date, type: RevenuePeriod, amount: number) {
  const next = new Date(date)
  if (type === 'Day') next.setDate(next.getDate() + amount)
  else if (type === 'Week') next.setDate(next.getDate() + 7 * amount)
  else if (type === 'Month') next.setMonth(next.getMonth() + amount)
  else if (type === 'Year') next.setFullYear(next.getFullYear() + amount)
  return next
}
function makeRevenuePoints(records: Analytics['revenueRecords'], period: RevenuePeriod, anchor: string, customFrom: string, customTo: string): { points: ChartPoint[]; from: Date; to: Date; previousFrom: Date; previousTo: Date } {
  const chosen = anchor ? new Date(`${anchor}T12:00:00`) : new Date()
  let from: Date, to: Date, previousFrom: Date, previousTo: Date, bucket: 'hour' | 'day' | 'month'
  if (period === 'Day') { from = startOfDay(chosen); to = new Date(from); to.setDate(to.getDate() + 1); previousFrom = new Date(from); previousFrom.setDate(previousFrom.getDate() - 1); previousTo = new Date(from); bucket = 'hour' }
  else if (period === 'Week') { from = startOfDay(chosen); from.setDate(from.getDate() - ((from.getDay() + 6) % 7)); to = new Date(from); to.setDate(to.getDate() + 7); previousFrom = new Date(from); previousFrom.setDate(previousFrom.getDate() - 7); previousTo = new Date(from); bucket = 'day' }
  else if (period === 'Month') { from = new Date(chosen.getFullYear(), chosen.getMonth(), 1); to = new Date(chosen.getFullYear(), chosen.getMonth() + 1, 1); previousFrom = new Date(chosen.getFullYear(), chosen.getMonth() - 1, 1); previousTo = new Date(from); bucket = 'day' }
  else if (period === 'Year') { from = new Date(chosen.getFullYear(), 0, 1); to = new Date(chosen.getFullYear() + 1, 0, 1); previousFrom = new Date(chosen.getFullYear() - 1, 0, 1); previousTo = new Date(from); bucket = 'month' }
  else { from = customFrom ? new Date(`${customFrom}T00:00:00`) : new Date(chosen.getFullYear(), chosen.getMonth(), 1); to = customTo ? new Date(`${customTo}T00:00:00`) : new Date(chosen.getFullYear(), chosen.getMonth() + 1, 1); to.setDate(to.getDate() + (customTo ? 1 : 0)); const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000)); previousTo = new Date(from); previousFrom = new Date(from); previousFrom.setDate(previousFrom.getDate() - days); bucket = days <= 60 ? 'day' : 'month' }
  const createBuckets = (begin: Date, end: Date) => {
    const map = new Map<string, ChartPoint>()
    const cursor = new Date(begin)
    while (cursor < end) {
      const key = bucket === 'hour' ? `${dateKey(cursor)}-${cursor.getHours()}` : bucket === 'day' ? dateKey(cursor) : `${cursor.getFullYear()}-${cursor.getMonth()}`
      const label = bucket === 'hour' ? `${String(cursor.getHours()).padStart(2, '0')}:00` : bucket === 'month' ? cursor.toLocaleDateString('en-GB', { month: 'short', timeZone: 'Africa/Cairo' }) : cursor.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Africa/Cairo' })
      map.set(key, { key, label, fullLabel: cursor.toLocaleString('en-GB', { timeZone: 'Africa/Cairo' }), revenue: 0, previousRevenue: 0 })
      if (bucket === 'hour') cursor.setHours(cursor.getHours() + 1)
      else if (bucket === 'day') cursor.setDate(cursor.getDate() + 1)
      else cursor.setMonth(cursor.getMonth() + 1)
    }
    return map
  }
  const current = createBuckets(from, to), previous = createBuckets(previousFrom, previousTo)
  const addRevenue = (dateValue: string, revenue: number, target: Map<string, ChartPoint>, rangeStart: Date, rangeEnd: Date, previousPeriod: boolean) => {
    const date = new Date(dateValue)
    if (date < rangeStart || date >= rangeEnd) return
    const key = bucket === 'hour' ? `${dateKey(date)}-${date.getHours()}` : bucket === 'day' ? dateKey(date) : `${date.getFullYear()}-${date.getMonth()}`
    const point = target.get(key)
    if (point) previousPeriod ? point.previousRevenue += revenue : point.revenue += revenue
  }
  records.forEach((record) => { addRevenue(record.date, record.revenue, current, from, to, false); addRevenue(record.date, record.revenue, previous, previousFrom, previousTo, true) })
  const previousValues = [...previous.values()]
  const points = [...current.values()].map((point, index) => ({ ...point, previousRevenue: previousValues[index]?.revenue ?? 0 }))
  return { points, from, to, previousFrom, previousTo }
}

function money(value: number) { return `EGP ${value.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` }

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
  const [period, setPeriod] = useState<RevenuePeriod>('Month')
  const [anchor, setAnchor] = useState(new Date().toISOString().slice(0, 10))
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null)
  const [profitFrom, setProfitFrom] = useState('')
  const [profitTo, setProfitTo] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (profitFrom) params.set('profit_from', profitFrom)
      if (profitTo) params.set('profit_to', profitTo)
      const qs = params.toString()
      const response = await fetch(`/api/dashboard${qs ? `?${qs}` : ''}`, { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load dashboard analytics.'))
      setData({ ...initialData, ...json.data })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.')
    } finally {
      setLoading(false)
    }
  }, [profitFrom, profitTo])

  useEffect(() => { void load() }, [load])

  const chart = useMemo(() => makeRevenuePoints(data.revenueRecords, period, anchor, customFrom, customTo), [data.revenueRecords, period, anchor, customFrom, customTo])
  const revenueTotal = chart.points.reduce((sum, point) => sum + point.revenue, 0)
  const previousTotal = chart.points.reduce((sum, point) => sum + point.previousRevenue, 0)
  const growth = previousTotal ? (revenueTotal - previousTotal) / previousTotal * 100 : revenueTotal ? 100 : 0
  const maxRevenue = Math.max(...chart.points.map((point) => Math.max(point.revenue, point.previousRevenue)), 1)
  const revenuePath = chart.points.map((point, index) => `${index ? 'L' : 'M'} ${(index / Math.max(1, chart.points.length - 1)) * 1000} ${200 - point.revenue / maxRevenue * 180}`).join(' ')
  const areaPath = chart.points.length ? `${revenuePath} L 1000 205 L 0 205 Z` : ''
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
      <div className="mb-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-sm font-semibold text-[#2A040C]">Profit overview</h2>
          <p className="mt-1 text-xs text-[#6D0B1E]/55">Calculated from delivered orders, recorded COGS, Bosta fees, and recorded refunds.</p>
        </div>
        <DateRangePicker
          from={profitFrom}
          to={profitTo}
          onChange={(nextFrom, nextTo) => {
            setProfitFrom(nextFrom)
            setProfitTo(nextTo)
          }}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Revenue" value={data.profitSalesRevenue} hint="Recognized revenue across orders; delivered sales only" currency />
        <MetricCard label="COGS" value={data.deliveredOrdersCogs} hint="Cost of delivered order items" currency />
        <MetricCard label="Logistics" value={data.allOrdersLogisticsCost} hint="Recorded logistics costs across all orders" currency />
        <MetricCard label="Operating expenses" value={data.operatingExpenses} hint="Operating expense" currency />
        <MetricCard label="Gross profit" value={data.grossProfit} hint="Delivered revenue − delivered COGS" accent currency />
        <MetricCard label="Estimated net profit" value={data.netProfit} hint="Gross profit − logistics across all orders − recorded refunds" currency />
      </div>
    </section>

    <section className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
      <article className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div><p className="text-sm font-medium text-[#2A040C]/70">Revenue Overview</p><div className="mt-1 flex flex-wrap items-baseline gap-3"><strong className="text-2xl font-semibold text-[#2A040C]">{money(revenueTotal)}</strong><span className={`text-xs font-semibold ${growth >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{growth >= 0 ? '↑' : '↓'} {Math.abs(growth).toFixed(1)}% vs previous period</span></div></div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] p-1">{(['Day', 'Week', 'Month', 'Year', 'Custom Date Range'] as RevenuePeriod[]).map((option) => <button key={option} onClick={() => { setPeriod(option); setHoveredPoint(null) }} className={`rounded-lg px-2.5 py-2 text-xs transition ${period === option ? 'bg-white font-semibold text-[#6D0B1E] shadow-sm' : 'text-[#2A040C]/65 hover:bg-white/70'}`}>{option}</button>)}</div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">{period === 'Day' && <label className="text-xs text-[#6D0B1E]/70">Day <input type="date" value={anchor} onChange={(event) => setAnchor(event.target.value)} className="ml-2 rounded-lg border border-[#6D0B1E]/15 px-2 py-1.5 text-[#2A040C]" /></label>}{period === 'Week' && <label className="text-xs text-[#6D0B1E]/70">Week of <input type="date" value={anchor} onChange={(event) => setAnchor(event.target.value)} className="ml-2 rounded-lg border border-[#6D0B1E]/15 px-2 py-1.5 text-[#2A040C]" /></label>}{period === 'Month' && <label className="text-xs text-[#6D0B1E]/70">Month <input type="month" value={anchor.slice(0, 7)} onChange={(event) => setAnchor(`${event.target.value}-01`)} className="ml-2 rounded-lg border border-[#6D0B1E]/15 px-2 py-1.5 text-[#2A040C]" /></label>}{period === 'Year' && <label className="text-xs text-[#6D0B1E]/70">Year <input type="number" min="2000" max="2100" value={Number(anchor.slice(0, 4))} onChange={(event) => setAnchor(`${event.target.value}-01-01`)} className="ml-2 w-24 rounded-lg border border-[#6D0B1E]/15 px-2 py-1.5 text-[#2A040C]" /></label>}{period === 'Custom Date Range' && <><label className="text-xs text-[#6D0B1E]/70">From <input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} className="ml-2 rounded-lg border border-[#6D0B1E]/15 px-2 py-1.5 text-[#2A040C]" /></label><label className="text-xs text-[#6D0B1E]/70">To <input type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} className="ml-2 rounded-lg border border-[#6D0B1E]/15 px-2 py-1.5 text-[#2A040C]" /></label></>}</div>
        <div className="relative mt-5 h-64 pl-12 sm:h-72 sm:pl-14">
          <div className="absolute inset-y-2 left-0 flex w-10 flex-col justify-between pb-7 text-right text-[9px] text-[#2A040C]/45 sm:w-12 sm:text-[10px]">{[1, .75, .5, .25, 0].map((ratio) => <span key={ratio}>{Math.round(maxRevenue * ratio).toLocaleString()}</span>)}</div>
          {chart.points.length ? <><svg viewBox="0 0 1000 205" preserveAspectRatio="none" className="absolute inset-0 h-[calc(100%-28px)] w-full pl-12 sm:pl-14" onMouseLeave={() => setHoveredPoint(null)}>
            <defs><linearGradient id="monthly-revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#8DD6F5" stopOpacity=".52" /><stop offset="100%" stopColor="#8DD6F5" stopOpacity=".02" /></linearGradient></defs>
            {[0, .25, .5, .75, 1].map((ratio) => <line key={ratio} x1="0" x2="1000" y1={ratio * 190 + 5} y2={ratio * 190 + 5} stroke="#64748B" strokeOpacity=".2" strokeDasharray="4 5" />)}
            <path d={areaPath} fill="url(#monthly-revenue-fill)" className="transition-all duration-500" /><path d={revenuePath} fill="none" stroke="#438EAA" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" className="transition-all duration-500" />
            {chart.points.map((point, index) => { const x = index / Math.max(1, chart.points.length - 1) * 1000; const y = 200 - point.revenue / maxRevenue * 180; return <g key={point.key} onMouseEnter={() => setHoveredPoint(index)} onFocus={() => setHoveredPoint(index)} tabIndex={0} role="button" aria-label={`${point.fullLabel}, ${money(point.revenue)}`}><line x1={x} x2={x} y1="0" y2="205" stroke="#2A040C" strokeOpacity={hoveredPoint === index ? .55 : 0} strokeWidth="1" vectorEffect="non-scaling-stroke" /><circle cx={x} cy={y} r={hoveredPoint === index ? 5 : 3} fill="#438EAA" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" /><rect x={x - 18} y="0" width="36" height="205" fill="transparent" /></g> })}
          </svg>{hoveredPoint !== null && chart.points[hoveredPoint] && <div className="pointer-events-none absolute left-1/2 top-3 z-10 w-56 -translate-x-1/2 rounded-xl border border-[#6D0B1E]/10 bg-white p-3 shadow-lg sm:left-[55%]"><p className="text-[10px] text-[#2A040C]/55">{chart.points[hoveredPoint].fullLabel}</p><p className="mt-1 text-xs text-[#2A040C]/65">Revenue</p><p className="text-lg font-semibold text-[#2A040C]">{money(chart.points[hoveredPoint].revenue)}</p><p className="mt-1 text-[10px] text-[#2A040C]/55">Previous: {money(chart.points[hoveredPoint].previousRevenue)}</p></div>}</> : <div className="grid h-full place-items-center rounded-xl border border-dashed border-[#6D0B1E]/15 text-sm text-[#6D0B1E]/55">No recognized revenue for this period</div>}
          <div className="absolute bottom-0 left-12 right-0 flex justify-between text-[9px] text-[#2A040C]/45 sm:left-14">{chart.points.filter((_, index) => index === 0 || index === chart.points.length - 1 || index % Math.max(1, Math.floor(chart.points.length / 5)) === 0).map((point, index) => <span key={`${point.key}-${index}`}>{point.label}</span>)}</div>
        </div>
      </article>

      <article className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="font-semibold text-[#2A040C]">Order outcomes</h2><p className="mt-1 text-xs text-[#6D0B1E]/55">Final statuses only</p>
        <div className="mt-5 flex items-center gap-5">
          <div className="grid h-28 w-28 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(#6D0B1E 0 ${deliveredShare}%, #E8BFC7 ${deliveredShare}% 100%)` }}><div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-white text-center"><span className="text-lg font-semibold text-[#2A040C]">{completedOrders}</span><span className="text-[9px] uppercase tracking-wide text-[#6D0B1E]/55">closed</span></div></div>
          <div className="space-y-3 text-xs"><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#6D0B1E]" /><span className="text-[#6D0B1E]/65">Delivered</span><strong className="ml-auto text-[#2A040C]">{data.deliveredOrders}</strong></p><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#E8BFC7]" /><span className="text-[#6D0B1E]/65">Returned</span><strong className="ml-auto text-[#2A040C]">{data.returnedOrders}</strong></p><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#C99A4A]" /><span className="text-[#6D0B1E]/65">In progress</span><strong className="ml-auto text-[#2A040C]">{data.inProgressOrders}</strong></p></div>
        </div>
        <div className="mt-6 rounded-xl bg-[#FAF7F8] p-3"><div className="flex justify-between text-xs"><span className="text-[#6D0B1E]/65">Return rate</span><strong className="text-[#6D0B1E]">{data.returnRate.toFixed(1)}%</strong></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#6D0B1E]/10"><div className="h-full rounded-full bg-[#6D0B1E]" style={{ width: `${Math.min(100, data.returnRate)}%` }} /></div></div>
      </article>
    </section>

    {!loading && !error && data.deliveredOrders === 0 && data.totalInventoryPieces === 0 && <div className="rounded-2xl border border-dashed border-[#6D0B1E]/20 bg-white/70 p-6 text-center text-sm text-[#6D0B1E]/65">Your overview will fill in as you confirm stock batches and sync orders.</div>}
  </div>
}
