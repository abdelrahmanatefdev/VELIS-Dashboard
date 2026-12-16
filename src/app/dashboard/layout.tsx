import { Suspense } from 'react'
import { connection } from 'next/server'
import { requireAuth } from '@/lib/supabase/auth'
import DashboardSidebar from '@/components/dashboard/sidebar'

function DashboardShellFallback() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F8] md:flex-row">
      <aside className="hidden w-64 shrink-0 bg-gradient-to-b from-[#540817] via-[#3E0511] to-[#29030B] p-6 md:block">
        <div className="h-6 w-24 rounded bg-white/15" />
        <div className="mt-8 space-y-2">
          <div className="h-10 w-full rounded-xl bg-white/10" />
          <div className="h-10 w-full rounded-xl bg-white/10" />
          <div className="h-10 w-full rounded-xl bg-white/10" />
        </div>
      </aside>
      <main className="flex-1 px-6 py-8 lg:px-10">
        <div className="mx-auto max-w-6xl">
          <div className="h-40 rounded-3xl border border-[#6D0B1E]/10 bg-white/70" />
        </div>
      </main>
    </div>
  )
}

async function AuthenticatedDashboardShell({
  children,
}: {
  children: React.ReactNode
}) {
  await connection()
  const user = await requireAuth()

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F8] text-[#2A040C] md:flex-row">
      <DashboardSidebar userEmail={user.email} />

      <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        <div className="mx-auto w-full min-w-0 max-w-6xl">{children}</div>
      </main>
    </div>
  )
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <Suspense fallback={<DashboardShellFallback />}>
      <AuthenticatedDashboardShell>{children}</AuthenticatedDashboardShell>
    </Suspense>
  )
}
