'use client'

import { useState } from 'react'
import { getReadableApiError } from '@/lib/api/client-error'

export type ExchangeItem = {
  id: string
  position: number
  outgoing_variant_id: string | null
  outgoing_deducted_at: string | null
  return_stock_layer_id: string | null
  return_disposition: string | null
  returned_at: string | null
}

type Variant = { id: string; sku: string; productName: string; sizeName: string; colorName: string }
type Layer = { id: string; current_unit_cost: number; received_at: string; batch_item?: { batch?: { batch_number: string } | null } | null }

export default function ExchangeItemsManager({ orderId, items, variants, returned, onUpdate }: {
  orderId: string
  items: ExchangeItem[]
  variants: Variant[]
  returned: boolean
  onUpdate: (data: unknown) => void
}) {
  const [outgoing, setOutgoing] = useState<Record<string, string>>({})
  const [incoming, setIncoming] = useState<Record<string, string>>({})
  const [layers, setLayers] = useState<Record<string, Layer[]>>({})
  const [selectedLayer, setSelectedLayer] = useState<Record<string, string>>({})
  const [disposition, setDisposition] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function loadLayers(itemId: string, variantId: string) {
    setIncoming((current) => ({ ...current, [itemId]: variantId }))
    setSelectedLayer((current) => ({ ...current, [itemId]: '' }))
    setLayers((current) => ({ ...current, [itemId]: [] }))
    if (!variantId) return
    setError('')
    try {
      const response = await fetch(`/api/inventory/${variantId}`, { cache: 'no-store' })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to load stock layers.'))
      setLayers((current) => ({ ...current, [itemId]: json.data.layers ?? [] }))
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to load stock layers.') }
  }

  async function save(itemId: string, body: Record<string, string>) {
    setBusy(itemId)
    setError('')
    try {
      const response = await fetch(`/api/orders/${orderId}/exchanges/${itemId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const json = await response.json()
      if (!response.ok || !json.success) throw new Error(getReadableApiError(json.error, 'Unable to update exchange.'))
      onUpdate(json.data)
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update exchange.') }
    finally { setBusy(null) }
  }

  const selectStyle = 'h-10 w-full rounded-xl border border-[#6D0B1E]/15 bg-white px-3 text-xs text-[#2A040C] outline-none focus:border-[#6D0B1E]'
  return <div className="space-y-3 rounded-xl border border-[#6D0B1E]/12 bg-white p-4 sm:col-span-4">
    <h3 className="font-semibold text-[#2A040C]">Exchange items</h3>
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    {items.map((item) => <div key={item.id} className="space-y-3 rounded-xl bg-[#FAF7F8] p-3">
      <p className="font-semibold text-[#2A040C]">Piece {item.position}</p>
      {item.outgoing_deducted_at ? <p className="text-emerald-700">Replacement deducted from FIFO stock · {variants.find((variant) => variant.id === item.outgoing_variant_id)?.sku ?? 'Assigned variant'}</p> : <>
        <label className="block text-[#6D0B1E]/70">Replacement to send</label>
        <div className="flex flex-col gap-2 sm:flex-row"><select className={selectStyle} value={outgoing[item.id] ?? item.outgoing_variant_id ?? ''} onChange={(event) => setOutgoing((current) => ({ ...current, [item.id]: event.target.value }))}>
          <option value="">Select replacement variant</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.productName} · {variant.sizeName} / {variant.colorName} ({variant.sku})</option>)}
        </select><button disabled={busy === item.id || !(outgoing[item.id] ?? item.outgoing_variant_id)} onClick={() => void save(item.id, { outgoing_variant_id: outgoing[item.id] ?? item.outgoing_variant_id! })} className="shrink-0 rounded-xl bg-[#6D0B1E] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Save replacement</button></div>
      </>}
      {returned && (item.returned_at ? <p className="text-emerald-700">Return recorded · {item.return_disposition?.replace('_', ' ')}</p> : <div className="space-y-2 border-t border-[#6D0B1E]/10 pt-3">
        <p className="font-semibold text-[#6D0B1E]">Returned piece</p>
        <select className={selectStyle} value={incoming[item.id] ?? ''} onChange={(event) => void loadLayers(item.id, event.target.value)}><option value="">Select returned variant</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.productName} · {variant.sizeName} / {variant.colorName} ({variant.sku})</option>)}</select>
        {incoming[item.id] && <select className={selectStyle} value={selectedLayer[item.id] ?? ''} onChange={(event) => setSelectedLayer((current) => ({ ...current, [item.id]: event.target.value }))}><option value="">Select original stock layer</option>{(layers[item.id] ?? []).map((layer) => <option key={layer.id} value={layer.id}>{layer.batch_item?.batch?.batch_number ?? 'Stock layer'} · EGP {Number(layer.current_unit_cost).toFixed(2)} · {new Date(layer.received_at).toLocaleDateString('en-GB')}</option>)}</select>}
        <select className={selectStyle} value={disposition[item.id] ?? ''} onChange={(event) => setDisposition((current) => ({ ...current, [item.id]: event.target.value }))}><option value="">Select condition</option><option value="restocked">Restock</option><option value="damaged">Damaged</option><option value="under_repair">Under repair</option></select>
        <button disabled={busy === item.id || !selectedLayer[item.id] || !disposition[item.id]} onClick={() => void save(item.id, { return_stock_layer_id: selectedLayer[item.id], disposition: disposition[item.id] })} className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Record return</button>
      </div>)}
    </div>)}
  </div>
}
