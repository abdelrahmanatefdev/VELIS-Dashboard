import { Suspense } from 'react'
import OrderDetailManager from '@/components/orders/order-detail-manager'

async function OrderDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <OrderDetailManager orderId={id} />
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
          Loading order details...
        </div>
      }
    >
      <OrderDetailLoader params={params} />
    </Suspense>
  )
}
