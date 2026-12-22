import { Suspense } from 'react'
import CashbookManager from '@/components/financial/cashbook-manager'
import { isCashbookTab } from '@/lib/financial/cashbook-tabs'

type CashbookPageProps = { searchParams: Promise<{ tab?: string }> }

async function CashbookWithTab({ searchParams }: CashbookPageProps) {
  const { tab } = await searchParams
  return <CashbookManager initialTab={isCashbookTab(tab) ? tab : 'history'} />
}

export default function CashbookPage({ searchParams }: CashbookPageProps) {
  return (
    <Suspense fallback={<p className="text-sm text-[#6D0B1E]/70">Loading Cashbook…</p>}>
      <CashbookWithTab searchParams={searchParams} />
    </Suspense>
  )
}
