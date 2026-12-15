'use client'

import { useState } from 'react'
import { BOSTA_DELIVERY_TYPES } from '@/lib/validations/bosta.schema'
import { BOSTA_STATE_CODES } from '@/lib/bosta/states'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'

const STATE_OPTIONS = Object.values(BOSTA_STATE_CODES)

export default function BostaTestClient() {
  const [type, setType] = useState<string>('SEND')
  const [trackingNumbers, setTrackingNumbers] = useState('')
  const [mobilePhones, setMobilePhones] = useState('')
  const [businessReference, setBusinessReference] = useState('')
  const [selectedStateCodes, setSelectedStateCodes] = useState<string[]>([])
  const [page, setPage] = useState('1')
  const [limit, setLimit] = useState('20')

  const [singleTracking, setSingleTracking] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [statusCode, setStatusCode] = useState<number | null>(null)
  const [durationMs, setDurationMs] = useState<number | null>(null)
  const [responseJson, setResponseJson] = useState<unknown>(null)

  function toggleStateCode(code: string) {
    setSelectedStateCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    )
  }

  async function handleSearchDeliveries(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setStatusCode(null)
    setDurationMs(null)
    setResponseJson(null)

    const body: Record<string, unknown> = {}
    if (type) body.type = type
    if (trackingNumbers.trim()) body.trackingNumbers = trackingNumbers.trim()
    if (mobilePhones.trim()) body.mobilePhones = mobilePhones.trim()
    if (businessReference.trim()) {
      body.businessReference = businessReference.trim()
    }
    if (selectedStateCodes.length > 0) body.stateCodes = selectedStateCodes
    if (page) body.page = Number(page)
    if (limit) body.limit = Number(limit)

    const started = performance.now()
    try {
      const res = await fetch('/api/bosta/deliveries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const elapsed = Math.round(performance.now() - started)
      setStatusCode(res.status)
      setDurationMs(elapsed)

      const json = (await res.json()) as {
        success: boolean
        data?: unknown
        error?: ApiErrorPayload
      }
      setResponseJson(json)

      if (!res.ok || !json.success) {
        setError(
          getReadableApiError(json.error, 'Bosta list request failed.')
        )
      }
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }

  async function handleGetSingle(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = singleTracking.trim()
    if (!trimmed) {
      setError('Please enter a tracking number.')
      return
    }

    setLoading(true)
    setError('')
    setStatusCode(null)
    setDurationMs(null)
    setResponseJson(null)

    const started = performance.now()
    try {
      const res = await fetch(
        `/api/bosta/deliveries/${encodeURIComponent(trimmed)}`,
        { cache: 'no-store' }
      )
      const elapsed = Math.round(performance.now() - started)
      setStatusCode(res.status)
      setDurationMs(elapsed)

      const json = (await res.json()) as {
        success: boolean
        data?: unknown
        error?: ApiErrorPayload
      }
      setResponseJson(json)

      if (!res.ok || !json.success) {
        setError(
          getReadableApiError(json.error, 'Bosta single delivery request failed.')
        )
      }
    } catch {
      setError('Unable to reach the server. Please check your connection.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#2A040C]">
          Bosta API Tester
        </h1>
        <p className="mt-1 text-sm text-[#6D0B1E]/70">
          Test <code className="font-mono text-xs">POST /api/bosta/deliveries</code>{' '}
          (list/search) and{' '}
          <code className="font-mono text-xs">
            GET /api/bosta/deliveries/[trackingNumber]
          </code>{' '}
          against your Bosta account.
        </p>
      </div>

      {/* Search / List Form */}
      <form
        onSubmit={handleSearchDeliveries}
        className="space-y-5 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#2A040C]">
            List / Search Deliveries (POST /deliveries/search)
          </h2>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-[#6D0B1E] px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#530816] disabled:opacity-50"
          >
            {loading ? 'Sending...' : 'Test List Endpoint'}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-[#480512]">
              Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            >
              <option value="">Any (omit)</option>
              {BOSTA_DELIVERY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-[#480512]">
              Tracking Numbers
            </label>
            <input
              type="text"
              value={trackingNumbers}
              onChange={(e) => setTrackingNumbers(e.target.value)}
              placeholder="e.g. 5108002, 5108003"
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-[#480512]">
              Mobile Phones
            </label>
            <input
              type="text"
              value={mobilePhones}
              onChange={(e) => setMobilePhones(e.target.value)}
              placeholder="e.g. 01234567890"
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-[#480512]">
              Business Reference
            </label>
            <input
              type="text"
              value={businessReference}
              onChange={(e) => setBusinessReference(e.target.value)}
              placeholder="e.g. 7221"
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-[#480512]">
              Page
            </label>
            <input
              type="number"
              min="1"
              value={page}
              onChange={(e) => setPage(e.target.value)}
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-[#480512]">
              Limit
            </label>
            <input
              type="number"
              min="1"
              max="100"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
          </div>
        </div>

        {/* State Codes Picker */}
        <div>
          <label className="mb-2 block text-xs font-semibold uppercase text-[#480512]">
            State Codes ({selectedStateCodes.length} selected)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {STATE_OPTIONS.map((s) => {
              const codeStr = String(s.code)
              const selected = selectedStateCodes.includes(codeStr)
              return (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => toggleStateCode(codeStr)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    selected
                      ? 'border-[#6D0B1E] bg-[#6D0B1E] text-white'
                      : 'border-[#6D0B1E]/15 bg-[#FAF7F8] text-[#2A040C] hover:border-[#6D0B1E]/40'
                  }`}
                >
                  {s.code} · {s.name}
                </button>
              )
            })}
          </div>
        </div>
      </form>

      {/* Single Delivery Lookup */}
      <form
        onSubmit={handleGetSingle}
        className="flex flex-col gap-3 rounded-2xl border border-[#6D0B1E]/12 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={singleTracking}
          onChange={(e) => setSingleTracking(e.target.value)}
          placeholder="Tracking number for GET /deliveries/business/{trackingNumber}"
          className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl border border-[#6D0B1E] px-4 py-2 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E] hover:text-white disabled:opacity-50"
        >
          Get Single Delivery
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Response Viewer */}
      {responseJson !== null && (
        <section className="overflow-hidden rounded-2xl border border-[#6D0B1E]/12 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-[#6D0B1E]/10 bg-[#FAF7F8] px-5 py-3 text-xs">
            <span className="font-semibold text-[#2A040C]">
              Response Payload
            </span>
            <div className="flex items-center gap-3 font-mono">
              {statusCode !== null && (
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    statusCode >= 200 && statusCode < 300
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  HTTP {statusCode}
                </span>
              )}
              {durationMs !== null && (
                <span className="text-[#2A040C]/60">{durationMs}ms</span>
              )}
            </div>
          </div>

          <pre className="max-h-[520px] overflow-auto p-5 font-mono text-xs text-[#2A040C]">
            {JSON.stringify(responseJson, null, 2)}
          </pre>
        </section>
      )}
    </div>
  )
}
