'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

type DateRangePickerProps = {
  from: string
  to: string
  onChange: (nextFrom: string, nextTo: string) => void
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatReadable(iso: string): string {
  if (!iso) return ''
  const date = new Date(`${iso}T12:00:00`)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

export default function DateRangePicker({
  from,
  to,
  onChange,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const initialMonth = useMemo(() => {
    const base = from ? new Date(`${from}T12:00:00`) : new Date()
    return new Date(base.getFullYear(), base.getMonth(), 1)
  }, [from])

  const [viewMonth, setViewMonth] = useState<Date>(initialMonth)
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside)
    }
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [open])

  function handleOpenToggle() {
    if (!open) {
      setDraftFrom(from)
      setDraftTo(to)
      setViewMonth(initialMonth)
    }
    setOpen((prev) => !prev)
  }

  function applyPreset(
    preset:
      | 'all'
      | 'today'
      | 'last7'
      | 'thisMonth'
      | 'lastMonth'
      | 'thisYear'
  ) {
    const now = new Date()
    const today = toIsoDate(now)

    if (preset === 'all') {
      setDraftFrom('')
      setDraftTo('')
      onChange('', '')
      setOpen(false)
      return
    }
    if (preset === 'today') {
      setDraftFrom(today)
      setDraftTo(today)
      onChange(today, today)
      setOpen(false)
      return
    }
    if (preset === 'last7') {
      const start = new Date(now)
      start.setDate(start.getDate() - 6)
      const f = toIsoDate(start)
      setDraftFrom(f)
      setDraftTo(today)
      onChange(f, today)
      setOpen(false)
      return
    }
    if (preset === 'thisMonth') {
      const f = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1))
      const t = toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0))
      setDraftFrom(f)
      setDraftTo(t)
      onChange(f, t)
      setOpen(false)
      return
    }
    if (preset === 'lastMonth') {
      const f = toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1))
      const t = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0))
      setDraftFrom(f)
      setDraftTo(t)
      onChange(f, t)
      setOpen(false)
      return
    }
    const f = toIsoDate(new Date(now.getFullYear(), 0, 1))
    const t = toIsoDate(new Date(now.getFullYear(), 11, 31))
    setDraftFrom(f)
    setDraftTo(t)
    onChange(f, t)
    setOpen(false)
  }

  function handleDayClick(iso: string) {
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(iso)
      setDraftTo('')
      return
    }
    if (iso < draftFrom) {
      setDraftTo(draftFrom)
      setDraftFrom(iso)
    } else {
      setDraftTo(iso)
    }
  }

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear()
    const month = viewMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const startOffset = (firstDay.getDay() + 6) % 7 // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    const cells: Array<{ iso: string; day: number } | null> = []
    for (let i = 0; i < startOffset; i++) cells.push(null)
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIsoDate(new Date(year, month, d))
      cells.push({ iso, day: d })
    }
    return cells
  }, [viewMonth])

  const labelText = useMemo(() => {
    if (!from && !to) return 'All time'
    if (from && to && from === to) return formatReadable(from)
    if (from && to) return `${formatReadable(from)} – ${formatReadable(to)}`
    if (from) return `From ${formatReadable(from)}`
    return `Until ${formatReadable(to)}`
  }, [from, to])

  return (
    <div ref={containerRef} className="relative inline-block">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleOpenToggle}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#6D0B1E]/20 bg-white px-3.5 text-xs font-semibold text-[#2A040C] shadow-xs transition hover:border-[#6D0B1E]/40 hover:bg-[#FAF7F8]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-4 w-4 text-[#6D0B1E]"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="18" rx="3" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span>{labelText}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-3.5 w-3.5 text-[#6D0B1E]/60"
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
              clipRule="evenodd"
            />
          </svg>
        </button>

        {(from || to) && (
          <button
            type="button"
            onClick={() => onChange('', '')}
            title="Clear date filter"
            aria-label="Clear date filter"
            className="grid h-9 w-9 place-items-center rounded-xl border border-[#6D0B1E]/15 bg-white text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]"
          >
            ✕
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[310px] rounded-2xl border border-[#6D0B1E]/15 bg-white p-4 shadow-xl sm:w-[440px]">
          <div className="flex flex-col gap-4 sm:flex-row">
            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5 sm:w-32 sm:flex-col sm:border-r sm:border-[#6D0B1E]/10 sm:pr-3">
              {[
                { id: 'all', label: 'All time' },
                { id: 'today', label: 'Today' },
                { id: 'last7', label: 'Last 7 days' },
                { id: 'thisMonth', label: 'This month' },
                { id: 'lastMonth', label: 'Last month' },
                { id: 'thisYear', label: 'This year' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    applyPreset(
                      p.id as
                        | 'all'
                        | 'today'
                        | 'last7'
                        | 'thisMonth'
                        | 'lastMonth'
                        | 'thisYear'
                    )
                  }
                  className="rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#2A040C]/80 transition hover:bg-[#6D0B1E]/10 hover:text-[#6D0B1E]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Calendar */}
            <div className="flex-1">
              <div className="mb-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(
                      new Date(
                        viewMonth.getFullYear(),
                        viewMonth.getMonth() - 1,
                        1
                      )
                    )
                  }
                  className="rounded-lg border border-[#6D0B1E]/15 px-2 py-1 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]"
                >
                  ‹
                </button>
                <span className="text-xs font-bold text-[#2A040C]">
                  {viewMonth.toLocaleDateString('en-US', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(
                      new Date(
                        viewMonth.getFullYear(),
                        viewMonth.getMonth() + 1,
                        1
                      )
                    )
                  }
                  className="rounded-lg border border-[#6D0B1E]/15 px-2 py-1 text-xs font-semibold text-[#6D0B1E] hover:bg-[#FAF7F8]"
                >
                  ›
                </button>
              </div>

              <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-[#6D0B1E]/55">
                {WEEKDAYS.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
                {calendarDays.map((cell, idx) => {
                  if (!cell) return <span key={`empty-${idx}`} />
                  const isEdge =
                    cell.iso === draftFrom || cell.iso === draftTo
                  const inRange =
                    draftFrom &&
                    draftTo &&
                    cell.iso > draftFrom &&
                    cell.iso < draftTo

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleDayClick(cell.iso)}
                      className={`h-8 rounded-lg font-medium transition ${
                        isEdge
                          ? 'bg-[#6D0B1E] font-semibold text-white'
                          : inRange
                            ? 'bg-[#6D0B1E]/12 text-[#6D0B1E]'
                            : 'text-[#2A040C] hover:bg-[#FAF7F8]'
                      }`}
                    >
                      {cell.day}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Footer Inputs & Apply */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#6D0B1E]/10 pt-3">
            <div className="flex items-center gap-1.5 text-[11px] text-[#6D0B1E]/75">
              <span className="font-mono">
                {draftFrom || 'Start'} → {draftTo || draftFrom || 'End'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftFrom('')
                  setDraftTo('')
                  onChange('', '')
                  setOpen(false)
                }}
                className="rounded-lg border border-[#6D0B1E]/15 px-3 py-1.5 text-xs font-medium text-[#2A040C] hover:bg-[#FAF7F8]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(draftFrom, draftTo || draftFrom)
                  setOpen(false)
                }}
                className="rounded-lg bg-[#6D0B1E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#530816]"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
