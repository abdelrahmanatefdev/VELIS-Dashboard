import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import { isRecognizedSale, recognizedOrderRevenue } from '@/lib/sales/revenue-recognition'

const PAGE_SIZE = 1000
const SYSTEM_CATEGORIES = new Set([
  'Stock and production costs',
  'Bosta shipping fees',
  'FlexShip collection',
  'Order payment',
  'Order collection',
  'Order adjustment',
  'Customer payments',
])

async function fetchAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>) {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error) throw mapError(error)
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

export type DashboardFilters = {
  profitFrom?: string
  profitTo?: string
}

function inDateRange(
  value: string | null | undefined,
  from?: string,
  to?: string
): boolean {
  if (!from && !to) return true
  if (!value) return false
  const ts = new Date(value).getTime()
  if (Number.isNaN(ts)) return false
  if (from && ts < new Date(`${from}T00:00:00`).getTime()) return false
  if (to && ts > new Date(`${to}T23:59:59.999`).getTime()) return false
  return true
}

export async function getDashboardAnalytics(filters: DashboardFilters = {}) {
  const { profitFrom, profitTo } = filters
  const hasProfitDateFilter = Boolean(profitFrom || profitTo)
  const supabase = await createClient()
  const [inventory, products, orders, shipments, orderItems, profits, financialCategories, orderTransactions] = await Promise.all([
    fetchAll((from, to) => supabase.from('inventory_available_stock').select('product_variant_id, on_hand_quantity, available_quantity, damaged_quantity, under_repair_quantity').range(from, to)),
    fetchAll((from, to) => supabase.from('products').select('id, default_selling_price').range(from, to)),
    fetchAll((from, to) => supabase.from('shopify_orders').select('id, order_source, direct_sale_status, sale_recognized_at, total_order_price, created_at').range(from, to)),
    fetchAll((from, to) => supabase.from('bosta_shipments').select('order_id, state_code, updated_at, deposited_at').range(from, to)),
    fetchAll((from, to) => supabase.from('order_items').select('order_id, quantity, item_status, unit_cost_expense').range(from, to)),
    fetchAll((from, to) => supabase.from('order_profit_summary').select('order_id, total_logistics_cost, total_refunds, active_cogs').range(from, to)),
    fetchAll((from, to) => supabase.from('financial_categories').select('id, name, accounting_treatment').eq('accounting_treatment', 'operating_expense').range(from, to)),
    hasProfitDateFilter
      ? fetchAll((from, to) => supabase.from('order_transactions').select('source, direction, amount, status, occurred_at').range(from, to))
      : Promise.resolve([] as Array<{ source: string; direction: string; amount: number; status: string; occurred_at: string }>),
  ])

  const operatingCategoryIds = financialCategories
    .filter((category) => !SYSTEM_CATEGORIES.has(category.name))
    .map((category) => category.id)
  const operatingMovements = operatingCategoryIds.length
    ? await fetchAll((from, to) => {
        let query = supabase
          .from('financial_movements')
          .select('amount')
          .eq('movement_type', 'outflow')
          .in('financial_category_id', operatingCategoryIds)
        if (profitFrom) query = query.gte('occurred_at', `${profitFrom}T00:00:00`)
        if (profitTo) query = query.lte('occurred_at', `${profitTo}T23:59:59.999`)
        return query.range(from, to)
      })
    : []
  const operatingExpenses = operatingMovements.reduce(
    (sum, movement) => sum + (Number(movement.amount) || 0),
    0
  )

  const variantIds = [...new Set(inventory.map((row) => row.product_variant_id))]
  const productById = new Map(products.map((product) => [product.id, Number(product.default_selling_price) || 0]))
  const variantRows = variantIds.length
    ? await supabase.from('product_variants').select('id, product_id').in('id', variantIds)
    : { data: [], error: null }
  if (variantRows.error) throw mapError(variantRows.error)
  const productByVariant = new Map((variantRows.data ?? []).map((variant) => [variant.id, productById.get(variant.product_id) ?? 0]))

  const inventorySummary = inventory.reduce((summary, row) => {
    const onHand = row.on_hand_quantity ?? 0
    const available = row.available_quantity ?? 0
    summary.totalInventoryPieces += onHand
    summary.availableStock += available
    summary.damagedPieces += row.damaged_quantity ?? 0
    summary.underRepairPieces += row.under_repair_quantity ?? 0
    const price = productByVariant.get(row.product_variant_id) ?? 0
    summary.inventoryValue += onHand * price
    summary.availableStockValue += available * price
    return summary
  }, { totalInventoryPieces: 0, availableStock: 0, damagedPieces: 0, underRepairPieces: 0, inventoryValue: 0, availableStockValue: 0 })

  const finalShipmentByOrder = new Map<string, (typeof shipments)[number]>()
  for (const shipment of shipments) {
    if (!shipment.order_id) continue
    const previous = finalShipmentByOrder.get(shipment.order_id)
    if (!previous || new Date(shipment.updated_at).getTime() > new Date(previous.updated_at).getTime()) {
      finalShipmentByOrder.set(shipment.order_id, shipment)
    }
  }
  const finalizedShipmentByOrder = new Map<string, (typeof shipments)[number]>()
  for (const shipment of shipments) {
    if (!shipment.order_id || ![45, 46].includes(shipment.state_code ?? 0)) continue
    const previous = finalizedShipmentByOrder.get(shipment.order_id)
    if (!previous || new Date(shipment.updated_at).getTime() > new Date(previous.updated_at).getTime()) finalizedShipmentByOrder.set(shipment.order_id, shipment)
  }
  const deliveredIds = new Set([...finalizedShipmentByOrder].filter(([, shipment]) => isRecognizedSale(shipment.state_code)).map(([id]) => id))
  const completedDirectSales = orders.filter((order) => order.order_source === 'direct' && order.direct_sale_status === 'completed')
  const completedDirectSaleIds = new Set(completedDirectSales.map((order) => order.id))
  const returnedIds = new Set([...finalizedShipmentByOrder].filter(([, shipment]) => shipment.state_code === 46).map(([id]) => id))
  const inProgressIds = new Set([...finalShipmentByOrder].filter(([, shipment]) => shipment.state_code !== 45 && shipment.state_code !== 46).map(([id]) => id))
  const orderById = new Map(orders.map((order) => [order.id, order]))
  const profitByOrder = new Map(profits.map((row) => [row.order_id, row]))

  const totals = {
    totalPiecesSold: orderItems.reduce((sum, item) => sum + ((deliveredIds.has(item.order_id) || completedDirectSaleIds.has(item.order_id)) && item.item_status === 'active' ? item.quantity : 0), 0),
    totalSalesRevenue: [...deliveredIds].reduce((sum, id) => sum + recognizedOrderRevenue(45, orderById.get(id)?.total_order_price), 0)
      + completedDirectSales.reduce((sum, order) => sum + (Number(order.total_order_price) || 0), 0),
    profitSalesRevenue: 0,
    deliveredOrdersCogs: 0,
    grossProfit: 0,
    netProfit: 0,
    allOrdersLogisticsCost: 0,
    recordedRefunds: 0,
    inProgressOrders: inProgressIds.size,
    returnedOrders: returnedIds.size,
    deliveredOrders: deliveredIds.size,
    returnRate: 0,
  }

  const profitDeliveredIds = hasProfitDateFilter
    ? [...deliveredIds].filter((id) => {
        const dateVal = finalizedShipmentByOrder.get(id)?.deposited_at ?? orderById.get(id)?.created_at
        return inDateRange(dateVal, profitFrom, profitTo)
      })
    : [...deliveredIds]

  const profitDirectSales = hasProfitDateFilter
    ? completedDirectSales.filter((order) =>
        inDateRange(order.sale_recognized_at ?? order.created_at, profitFrom, profitTo)
      )
    : completedDirectSales

  const profitRevenue =
    profitDeliveredIds.reduce(
      (sum, id) => sum + recognizedOrderRevenue(45, orderById.get(id)?.total_order_price),
      0
    ) +
    profitDirectSales.reduce(
      (sum, order) => sum + (Number(order.total_order_price) || 0),
      0
    )

  let cogs = 0
  let refunds = 0
  for (const id of profitDeliveredIds) {
    const profit = profitByOrder.get(id)
    cogs += Number(profit?.active_cogs) || 0
    if (!hasProfitDateFilter) {
      refunds += Number(profit?.total_refunds) || 0
    }
  }
  for (const order of profitDirectSales) {
    const profit = profitByOrder.get(order.id)
    cogs += Number(profit?.active_cogs) || 0
  }

  let allOrdersLogisticsCost = 0
  if (hasProfitDateFilter) {
    for (const tx of orderTransactions) {
      if (!inDateRange(tx.occurred_at, profitFrom, profitTo)) continue
      if (tx.direction === 'outflow' && tx.source === 'bosta_fee') {
        allOrdersLogisticsCost += Number(tx.amount) || 0
      } else if (
        tx.direction === 'outflow' &&
        (tx.source === 'instapay' || tx.source === 'manual_adjustment') &&
        (tx.status === 'verified' || tx.status === 'settled')
      ) {
        refunds += Number(tx.amount) || 0
      }
    }
  } else {
    allOrdersLogisticsCost = orders.reduce((sum, order) => {
      return sum + (Number(profitByOrder.get(order.id)?.total_logistics_cost) || 0)
    }, 0)
  }

  totals.profitSalesRevenue = profitRevenue
  totals.grossProfit = profitRevenue - cogs
  totals.deliveredOrdersCogs = cogs
  totals.allOrdersLogisticsCost = allOrdersLogisticsCost
  totals.recordedRefunds = refunds
  totals.netProfit = totals.grossProfit - allOrdersLogisticsCost - refunds
  const completedCount = totals.deliveredOrders + totals.returnedOrders
  totals.returnRate = completedCount ? totals.returnedOrders / completedCount * 100 : 0

  const revenueRecords = [...deliveredIds].flatMap((id) => {
    const order = orderById.get(id)
    const depositedAt = finalizedShipmentByOrder.get(id)?.deposited_at
    if (!order || !depositedAt) return []
    return [{ date: depositedAt, revenue: recognizedOrderRevenue(45, order.total_order_price) }]
  }).concat(completedDirectSales.flatMap((order) => order.sale_recognized_at
    ? [{ date: order.sale_recognized_at, revenue: Number(order.total_order_price) || 0 }]
    : []))

  return { ...inventorySummary, ...totals, operatingExpenses, revenueRecords }
}

function mapError(error: PostgrestError) {
  if (error.code === '42501') return new AppError('PERMISSION_DENIED', 'Database permission denied while loading dashboard analytics.', 403)
  return new AppError('DATABASE_ERROR', 'Failed to load dashboard analytics', 500, { code: error.code, message: error.message })
}
