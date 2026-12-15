import Link from 'next/link'

export default function DashboardPage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center rounded-3xl border border-[#6D0B1E]/10 bg-white p-10 text-center shadow-xs">
      <span className="rounded-full bg-[#6D0B1E]/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-widest text-[#6D0B1E]">
        VELIS Dashboard
      </span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#2A040C]">
        Dashboard Overview
      </h1>
      <p className="mt-2 max-w-md text-sm text-[#6D0B1E]/70">
        Analytics, sales summaries, and operational metrics will be built here
        in a later phase. Use the sidebar to manage your products.
      </p>

      <Link
        href="/dashboard/products"
        className="mt-6 rounded-xl bg-[#6D0B1E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#530816]"
      >
        Go to Products
      </Link>
    </div>
  )
}
