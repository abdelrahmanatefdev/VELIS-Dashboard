'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import LogoutButton from '@/components/auth/logout-button'

const PRIMARY_NAV_ITEMS = [
  { label: 'Products', href: '/dashboard/products' },
  { label: 'Batch', href: '/dashboard/stock' },
  { label: 'Inventory', href: '/dashboard/inventory' },
]

const SECONDARY_NAV_ITEMS = [
  { label: 'Sales', href: '/dashboard/sales' },
  { label: 'Orders', href: '/dashboard/orders' },
  { label: 'Cashbook', href: '/dashboard/cashbook' },
  { label: 'Settings', href: '/dashboard/settings' },
  { label: 'Bosta Test', href: '/dashboard/bosta' },
]

export default function DashboardSidebar({
  userEmail,
}: {
  userEmail?: string
}) {
  const pathname = usePathname()

  return (
    <>
      {/* Mobile Header */}
      <header className="flex w-full min-w-0 flex-wrap items-center justify-between gap-y-2 border-b border-[#6D0B1E]/15 bg-[#3D0612] px-4 py-3 text-white md:hidden">
        <Link
          href="/dashboard"
          className="shrink-0 text-base font-bold tracking-[0.22em] text-white"
        >
          VELIS
        </Link>
        <nav className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1 text-[11px] font-medium">
          {PRIMARY_NAV_ITEMS.map((item, index) => {
            const active = pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                style={index === 0 ? { borderLeft: '2px solid rgba(255,255,255,0.5)', marginLeft: 4, paddingLeft: 8 } : undefined}
                className={`shrink-0 rounded-lg px-1.5 py-1.5 transition ${
                  active
                    ? 'bg-white text-[#480512]'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
          <span aria-hidden="true" className="mx-1 h-6 w-px self-center bg-white/50" />
          {SECONDARY_NAV_ITEMS.map((item) => {
            const active = pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={['shrink-0 rounded-lg px-1.5 py-1.5 transition', active
                  ? 'bg-white text-[#480512]'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'].join(' ')}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-gradient-to-b from-[#540817] via-[#3E0511] to-[#29030B] p-6 text-white md:flex">
        <div className="space-y-8">
          <Link href="/dashboard" className="block">
            <span className="text-xl font-bold tracking-[0.28em] text-white">
              VELIS
            </span>
            <p className="mt-1 text-[11px] uppercase tracking-widest text-rose-200/60">
              Brand Studio
            </p>
          </Link>

          <nav className="space-y-1.5">
            <div aria-hidden="true" className="my-4 border-t-2 border-white/35" />
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                    active
                      ? 'bg-white text-[#480512] shadow-sm'
                      : 'text-rose-100/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#6D0B1E]" />
                  )}
                </Link>
              )
            })}
            <div aria-hidden="true" className="my-4 border-t-2 border-white/35" />
            {SECONDARY_NAV_ITEMS.map((item) => {
              const active = pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={['flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-medium transition', active
                    ? 'bg-white text-[#480512] shadow-sm'
                    : 'text-rose-100/80 hover:bg-white/10 hover:text-white'].join(' ')}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#6D0B1E]" />
                  )}
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-white/10 pt-5">
          {userEmail && (
            <p className="truncate text-xs text-rose-100/70" title={userEmail}>
              {userEmail}
            </p>
          )}
          <LogoutButton />
        </div>
      </aside>
    </>
  )
}
