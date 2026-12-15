import { Suspense } from 'react'
import ProductDetailManager from '@/components/products/product-detail-manager'

async function ProductDetailLoader({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <ProductDetailManager productId={id} />
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
          Loading product details...
        </div>
      }
    >
      <ProductDetailLoader params={params} />
    </Suspense>
  )
}
