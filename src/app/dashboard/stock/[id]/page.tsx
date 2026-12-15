import { Suspense } from 'react'
import BatchDetailManager from '@/components/stock/batch-detail-manager'

async function BatchDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <BatchDetailManager batchId={id} />
}

export default function StockBatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
          Loading batch details...
        </div>
      }
    >
      <BatchDetailLoader params={params} />
    </Suspense>
  )
}
