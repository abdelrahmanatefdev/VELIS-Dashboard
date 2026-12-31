'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import LogoutButton from '@/components/auth/logout-button'

const PRIMARY_NAV_ITEMS = [
  { label: 'Products', href: '/dashboard/products' },
  { label: 'Batch', href: '/dashboard/stock' },
  { label: 'Inventory', href: '/dashboard/inventory' },
]

const SECONDARY_NAV_ITEMS = [
  { label: 'Sales', href: '/dashboard/sales' },
  { label: 'Orders', href: '/dashboard/orders' },
  { label: 'Direct Sales', href: '/dashboard/direct-sales' },
  { label: 'Settings', href: '/dashboard/settings' },
  { label: 'Bosta Wallet', href: '/dashboard/bosta-wallet' },
  { label: 'Velis Account', href: '/dashboard/velis-account' },
]
const GENERAL_NAV_ITEMS = SECONDARY_NAV_ITEMS.filter((item) => !['/dashboard/bosta-wallet', '/dashboard/velis-account'].includes(item.href))
const MOBILE_GENERAL_NAV_ITEMS = GENERAL_NAV_ITEMS.filter((item) => item.href !== '/dashboard/settings')
const DESKTOP_SECONDARY_NAV_ITEMS = SECONDARY_NAV_ITEMS.filter((item) => item.href !== '/dashboard/settings')
const DESKTOP_GENERAL_NAV_ITEMS = DESKTOP_SECONDARY_NAV_ITEMS.filter((item) => !['/dashboard/bosta-wallet', '/dashboard/velis-account'].includes(item.href))
const FINANCIAL_NAV_ITEMS = DESKTOP_SECONDARY_NAV_ITEMS.filter((item) => ['/dashboard/bosta-wallet', '/dashboard/velis-account'].includes(item.href))

export default function DashboardSidebar({
  userEmail,
}: {
  userEmail?: string
}) {
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [mobileMenuOpen])

  function mobileLinkClass(active: boolean) {
    return `flex min-h-11 items-center justify-between rounded-xl px-3.5 text-sm font-medium transition ${active
      ? 'bg-white text-[#480512] shadow-sm'
      : 'text-rose-100/85 hover:bg-white/10 hover:text-white'}`
  }

  return (
    <>
      {/* Mobile header and slide-in navigation */}
      <header className="flex h-14 w-full min-w-0 items-center justify-between border-b border-[#6D0B1E]/15 bg-[#3D0612] px-4 text-white md:hidden">
        <Link
          href="/dashboard"
          className="shrink-0 text-base font-bold tracking-[0.22em] text-white"
        >
          VELIS
        </Link>
        <button
          type="button"
          aria-label="Open navigation menu"
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-dashboard-menu"
          onClick={() => setMobileMenuOpen(true)}
          className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
            <circle cx="19" cy="6" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="19" cy="18" r="1.5" fill="currentColor" stroke="none" />
          </svg>
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-[#180208]/55 backdrop-blur-[1px]"
          />
          <aside
            id="mobile-dashboard-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard navigation"
            className="absolute inset-y-0 left-0 flex w-[min(84vw,320px)] flex-col justify-between overflow-y-auto bg-gradient-to-b from-[#540817] via-[#3E0511] to-[#29030B] p-5 text-white shadow-2xl"
          >
            <div>
              <div className="mb-7 flex items-center justify-between">
                <Link href="/dashboard" className="text-xl font-bold tracking-[0.28em]">VELIS</Link>
                <button type="button" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} className="grid h-9 w-9 place-items-center rounded-xl border border-white/15 text-white/80 hover:bg-white/10">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
              </div>
              <nav className="space-y-1.5">
                <Link href="/dashboard" className={mobileLinkClass(pathname === '/dashboard')}>Business Overview</Link>
                <div aria-hidden="true" className="my-4 border-t-2 border-white/35" />
                {PRIMARY_NAV_ITEMS.map((item) => <Link key={item.href} href={item.href} className={mobileLinkClass(pathname.startsWith(item.href))}>{item.label}</Link>)}
                <div aria-hidden="true" className="my-4 border-t-2 border-white/35" />
                {MOBILE_GENERAL_NAV_ITEMS.map((item) => <Link key={item.href} href={item.href} className={mobileLinkClass(pathname.startsWith(item.href))}>{item.label}</Link>)}
                <div aria-hidden="true" className="my-4 border-t-2 border-white/35" />
                {FINANCIAL_NAV_ITEMS.map((item) => <Link key={item.href} href={item.href} className={mobileLinkClass(pathname.startsWith(item.href))}>{item.label}</Link>)}
              </nav>
            </div>
            <div className="mt-8 space-y-3 border-t border-white/15 pt-4">
              {userEmail && <p className="truncate text-xs text-rose-100/70" title={userEmail}>{userEmail}</p>}
              <Link href="/dashboard/settings" className={mobileLinkClass(pathname.startsWith('/dashboard/settings'))}>
                <span className="flex items-center gap-3">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z" /><path d="m19.4 15 .08.08a1.75 1.75 0 0 1-2.48 2.48l-.08-.08a1.75 1.75 0 0 0-2.98 1.24v.12a1.75 1.75 0 0 1-3.5 0v-.12a1.75 1.75 0 0 0-2.98-1.24l-.08.08a1.75 1.75 0 1 1-2.48-2.48l.08-.08a1.75 1.75 0 0 0-1.24-2.98h-.12a1.75 1.75 0 0 1 0-3.5h.12a1.75 1.75 0 0 0 1.24-2.98l-.08-.08a1.75 1.75 0 1 1 2.48-2.48l.08.08a1.75 1.75 0 0 0 2.98-1.24v-.12a1.75 1.75 0 0 1 3.5 0v.12a1.75 1.75 0 0 0 2.98 1.24l.08-.08a1.75 1.75 0 1 1 2.48 2.48l-.08.08a1.75 1.75 0 0 0 1.24 2.98h.12a1.75 1.75 0 0 1 0 3.5h-.12A1.75 1.75 0 0 0 19.4 15Z" /></svg>
                  Settings
                </span>
              </Link>
              <LogoutButton />
            </div>
          </aside>
        </div>
      )}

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
            <Link
              href="/dashboard"
              className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                pathname === '/dashboard'
                  ? 'bg-white text-[#480512] shadow-sm'
                  : 'text-rose-100/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span>Business Overview</span>
              {pathname === '/dashboard' && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#6D0B1E]" />
              )}
            </Link>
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
            {DESKTOP_GENERAL_NAV_ITEMS.map((item) => {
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
            <div aria-hidden="true" className="my-4 border-t-2 border-white/35" />
            {FINANCIAL_NAV_ITEMS.map((item) => {
              const active = pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-medium transition ${active
                    ? 'bg-white text-[#480512] shadow-sm'
                    : 'text-rose-100/80 hover:bg-white/10 hover:text-white'}`}
                >
                  <span>{item.label}</span>
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-[#6D0B1E]" />}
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
          <div className="flex items-center gap-2">
            <LogoutButton />
            <Link href="/dashboard/settings" aria-label="Settings" title="Settings" className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition ${pathname.startsWith('/dashboard/settings') ? 'border-white bg-white text-[#480512]' : 'border-white/15 bg-white/10 text-white hover:bg-white/20'}`}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z" />
                <path d="m19.4 15 .08.08a1.75 1.75 0 0 1-2.48 2.48l-.08-.08a1.75 1.75 0 0 0-2.98 1.24v.12a1.75 1.75 0 0 1-3.5 0v-.12a1.75 1.75 0 0 0-2.98-1.24l-.08.08a1.75 1.75 0 1 1-2.48-2.48l.08-.08a1.75 1.75 0 0 0-1.24-2.98h-.12a1.75 1.75 0 0 1 0-3.5h.12a1.75 1.75 0 0 0 1.24-2.98l-.08-.08a1.75 1.75 0 1 1 2.48-2.48l.08.08a1.75 1.75 0 0 0 2.98-1.24v-.12a1.75 1.75 0 0 1 3.5 0v.12a1.75 1.75 0 0 0 2.98 1.24l.08-.08a1.75 1.75 0 1 1 2.48 2.48l-.08.08a1.75 1.75 0 0 0 1.24 2.98h.12a1.75 1.75 0 0 1 0 3.5h-.12A1.75 1.75 0 0 0 19.4 15Z" />
              </svg>
            </Link>
          </div>
        </div>
      </aside>
    </>
  )
}
