import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type { z } from 'zod'
import type { salesQuerySchema } from '@/lib/validations/sales.schema'

type VariantLine = {
  id: string
  quantity: number
  item_name: string | null
  sku_snapshot: string | null
  variant: {
    id: string
    sku: string
    product_id: string
    product: { name: string } | null
    size: { name: string } | null
    color: { name: string } | null
  } | null
}

type FinalShipment = {
  id: string
  type: string
  state_code: number | null
  state_value: string | null
  updated_at: string
}

type SalesOrder = {
  id: string
  order_number: string
  shopify_order_id: string | null
  created_at: string
  total_order_price: number
  shipments: FinalShipment[]
  items: VariantLine[]
}

export async function listSales(query: z.infer<typeof salesQuerySchema>) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1

  const { data, error, count } = await supabase
    .from('shopify_orders')
    .select(
      'id, order_number, shopify_order_id, created_at, total_order_price, shipments:bosta_shipments!inner(id, type, state_code, state_value, updated_at), items:order_items(id, quantity, item_name, sku_snapshot, variant:product_variants(id, sku, product_id, size:product_sizes(name), color:product_colors(name)))',
      { count: 'exact' }
    )
    .in('shipments.state_code', [45, 46])
    .order('created_at', { ascending: false })
    .range(from, to)

  if (error) throw mapSalesError(error)

  const orders = (data ?? []) as unknown as SalesOrder[]
  const orderIds = orders.map((order) => order.id)
  const profitByOrder = new Map<string, Record<string, unknown>>()
  const productIds = [
    ...new Set(
      orders.flatMap((order) =>
        order.items
          .map((item) => item.variant?.product_id)
          .filter((id): id is string => Boolean(id))
      )
    ),
  ]
  const productNames = new Map<string, string>()

  if (productIds.length > 0) {
    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('id, name')
      .in('id', productIds)

    if (productsError) throw mapSalesError(productsError)
    for (const product of products ?? []) {
      productNames.set(product.id, product.name)
    }
  }

  if (orderIds.length > 0) {
    const { data: summaries, error: summaryError } = await supabase
      .from('order_profit_summary')
      .select('order_id, total_logistics_cost, active_cogs')
      .in('order_id', orderIds)

    if (summaryError) throw mapSalesError(summaryError)
    for (const summary of summaries ?? []) {
      profitByOrder.set(summary.order_id, summary)
    }
  }

  const items = orders.map((order) => {
    const finalShipment = [...order.shipments]
      .filter((shipment) => [45, 46].includes(shipment.state_code ?? 0))
      .sort(
        (a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      )[0]
    const delivered = finalShipment?.state_code === 45
    const summary = profitByOrder.get(order.id)
    const revenue = delivered ? Number(order.total_order_price) || 0 : 0
    const logisticCost = Number(summary?.total_logistics_cost) || 0
    const cogs = delivered ? Number(summary?.active_cogs) || 0 : 0
    const items = order.items.map((item) => ({
      ...item,
      variant: item.variant
        ? {
            ...item.variant,
            product: productNames.has(item.variant.product_id)
              ? { name: productNames.get(item.variant.product_id)! }
              : null,
          }
        : null,
    }))

    return {
      ...order,
      items,
      final_status:
        finalShipment?.state_code === 45
          ? 'Delivered'
          : 'Returned to business',
      type: order.shopify_order_id ? 'Shopify Order' : 'Bosta Order',
      revenue,
      logistic_cost: logisticCost,
      cogs,
      profit_loss: revenue - logisticCost - cogs,
    }
  })

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total: count ?? 0,
      totalPages: count ? Math.ceil(count / query.limit) : 0,
    },
  }
}

function mapSalesError(error: PostgrestError): AppError {
  if (error.code === '42501') {
    return new AppError(
      'PERMISSION_DENIED',
      'Database permission denied. Ensure the latest migration has been pushed.',
      403
    )
  }
  return new AppError('DATABASE_ERROR', 'Failed to load sales data', 500, {
    code: error.code,
    message: error.message,
  })
}
