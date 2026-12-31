import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type { z } from 'zod'
import type {
  assignOrderItemVariantSchema,
  createOrderTransactionSchema,
  listOrdersQuerySchema,
  resolveReturnDispositionSchema,
  updateOrderSchema,
} from '@/lib/validations/order.schema'

function mapOrderError(error: PostgrestError, fallback: string): AppError {
  if (error.code === 'P0001') {
    if (error.message.toLowerCase().includes('insufficient')) {
      return new AppError('INSUFFICIENT_STOCK', error.message, 400)
    }
    return new AppError('BUSINESS_RULE_VIOLATION', error.message, 400)
  }
  if (error.code === '42501') {
    return new AppError(
      'PERMISSION_DENIED',
      'Database permission denied. Ensure the latest migration has been pushed.',
      403
    )
  }
  return new AppError('DATABASE_ERROR', fallback, 500, {
    code: error.code,
    message: error.message,
  })
}

export async function listOrders(query: z.infer<typeof listOrdersQuerySchema>) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1
  const orderSelect = query.state_value || query.delivery_type
    ? '*, shipments:bosta_shipments!inner(id, tracking_number, type, state_code, state_value, current_cod, original_cod, is_wallet_settled), items:order_items(id, variant_id, quantity, item_status, is_stock_deducted, return_disposition)'
    : '*, shipments:bosta_shipments(id, tracking_number, type, state_code, state_value, current_cod, original_cod, is_wallet_settled), items:order_items(id, variant_id, quantity, item_status, is_stock_deducted, return_disposition)'

  let dbQuery = supabase
    .from('shopify_orders')
    .select(orderSelect, { count: 'exact' })
    .neq('order_source', 'direct')
    .order('created_at', { ascending: false })
    .range(from, to)

  if (query.financial_status) {
    dbQuery = dbQuery.eq('financial_status', query.financial_status)
  }
  if (query.return_disposition_status) {
    dbQuery = dbQuery.eq(
      'return_disposition_status',
      query.return_disposition_status
    )
  }
  if (query.state_value) {
    dbQuery = dbQuery.eq('shipments.state_value', query.state_value)
  }
  if (query.delivery_type) {
    dbQuery = dbQuery.eq('shipments.type', query.delivery_type)
  }
  if (query.search) {
    dbQuery = dbQuery.or(
      `order_number.ilike.%${query.search}%,customer_name.ilike.%${query.search}%,customer_phone.ilike.%${query.search}%`
    )
  }

  const { data: orders, error, count } = await dbQuery
  if (error) throw mapOrderError(error, 'Failed to fetch orders')

  const orderIds = (orders ?? []).map((o) => o.id)
  const profitMap = new Map<string, Record<string, unknown>>()

  if (orderIds.length > 0) {
    const { data: summaries } = await supabase
      .from('order_profit_summary')
      .select('*')
      .in('order_id', orderIds)

    for (const s of summaries ?? []) {
      profitMap.set(s.order_id, s)
    }
  }

  const items = (orders ?? []).map((o) => ({
    ...o,
    profit_summary: profitMap.get(o.id) ?? {
      total_revenue_collected: 0,
      total_refunds: 0,
      total_logistics_cost: 0,
      active_cogs: 0,
      net_profit_loss: 0,
    },
  }))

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

export async function getOrderById(orderId: string) {
  const supabase = await createClient()

  const { data: order, error: orderErr } = await supabase
    .from('shopify_orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle()

  if (orderErr) throw mapOrderError(orderErr, 'Failed to fetch order')
  if (!order) throw new AppError('NOT_FOUND', 'Order not found', 404)

  const [itemsRes, shipmentsRes, txRes, profitRes] = await Promise.all([
    supabase
      .from('order_items')
      .select(
        '*, variant:product_variants(id, sku, product_id, size:product_sizes(id, name), color:product_colors(id, name, hex_code))'
      )
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
    supabase
      .from('bosta_shipments')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false }),
    supabase
      .from('order_transactions')
      .select('*')
      .eq('order_id', orderId)
      .order('occurred_at', { ascending: false }),
    supabase
      .from('order_profit_summary')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle(),
  ])

  if (itemsRes.error) throw mapOrderError(itemsRes.error, 'Failed to fetch order items')
  if (shipmentsRes.error) throw mapOrderError(shipmentsRes.error, 'Failed to fetch shipments')
  if (txRes.error) throw mapOrderError(txRes.error, 'Failed to fetch transactions')

  const exchangeShipmentIds = (shipmentsRes.data ?? [])
    .filter((shipment) => shipment.type === 'EXCHANGE')
    .map((shipment) => shipment.id)
  const exchangeItems = exchangeShipmentIds.length
    ? await supabase.from('bosta_exchange_items').select('*').in('bosta_shipment_id', exchangeShipmentIds).order('position')
    : { data: [], error: null }
  if (exchangeItems.error) throw mapOrderError(exchangeItems.error, 'Failed to fetch exchange items')

  return {
    ...order,
    items: itemsRes.data ?? [],
    shipments: (shipmentsRes.data ?? []).map((shipment) => ({
      ...shipment,
      exchange_items: (exchangeItems.data ?? []).filter((item) => item.bosta_shipment_id === shipment.id),
    })),
    transactions: txRes.data ?? [],
    profit_summary: profitRes.data ?? {
      total_revenue_collected: 0,
      total_refunds: 0,
      total_logistics_cost: 0,
      active_cogs: 0,
      net_profit_loss: 0,
    },
  }
}

export async function processExchangeItem(orderId: string, itemId: string, input: {
  outgoing_variant_id?: string
  return_stock_layer_id?: string
  disposition?: 'restocked' | 'damaged' | 'under_repair'
}) {
  const supabase = await createClient()
  const { data: item, error: lookupError } = await supabase
    .from('bosta_exchange_items').select('bosta_shipment_id').eq('id', itemId).maybeSingle()
  if (lookupError) throw mapOrderError(lookupError, 'Failed to fetch exchange item')
  if (!item) throw new AppError('NOT_FOUND', 'Exchange item not found', 404)
  const { data: shipment, error: shipmentError } = await supabase
    .from('bosta_shipments').select('id').eq('id', item.bosta_shipment_id).eq('order_id', orderId).eq('type', 'EXCHANGE').maybeSingle()
  if (shipmentError) throw mapOrderError(shipmentError, 'Failed to verify exchange')
  if (!shipment) throw new AppError('NOT_FOUND', 'Exchange does not belong to this order', 404)
  const { error } = await supabase.rpc('process_bosta_exchange_item', {
    p_item_id: itemId,
    p_outgoing_variant_id: input.outgoing_variant_id ?? null,
    p_return_layer_id: input.return_stock_layer_id ?? null,
    p_disposition: input.disposition ?? null,
  })
  if (error) throw mapOrderError(error, 'Failed to process exchange item')
  return getOrderById(orderId)
}

export async function updateOrder(
  orderId: string,
  input: z.infer<typeof updateOrderSchema>
) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('shopify_orders')
    .update(input)
    .eq('id', orderId)
    .select('id')
    .maybeSingle()

  if (error) throw mapOrderError(error, 'Failed to update order')
  if (!data) throw new AppError('NOT_FOUND', 'Order not found', 404)

  return getOrderById(orderId)
}

export async function assignOrderItemVariant(
  orderId: string,
  itemId: string,
  input: z.infer<typeof assignOrderItemVariantSchema>
) {
  const supabase = await createClient()

  const { data: existing, error: fetchErr } = await supabase
    .from('order_items')
    .select('id, is_stock_deducted')
    .eq('id', itemId)
    .eq('order_id', orderId)
    .maybeSingle()

  if (fetchErr) throw mapOrderError(fetchErr, 'Failed to verify order item')
  if (!existing) throw new AppError('NOT_FOUND', 'Order item not found', 404)
  if (existing.is_stock_deducted) {
    throw new AppError(
      'BUSINESS_RULE_VIOLATION',
      'Cannot change variant after stock has already been deducted',
      400
    )
  }

  const updates: Record<string, unknown> = { variant_id: input.variant_id }
  if (input.quantity !== undefined) updates.quantity = input.quantity

  const { error: updateErr } = await supabase
    .from('order_items')
    .update(updates)
    .eq('id', itemId)

  if (updateErr) throw mapOrderError(updateErr, 'Failed to assign variant')

  if (input.deduct_stock) {
    const { error: deductErr } = await supabase.rpc('deduct_order_item_fifo', {
      p_order_item_id: itemId,
    })
    if (deductErr) throw mapOrderError(deductErr, 'Failed to deduct FIFO stock')
  }

  return getOrderById(orderId)
}

export async function resolveOrderItemReturn(
  orderId: string,
  itemId: string,
  input: z.infer<typeof resolveReturnDispositionSchema>
) {
  const supabase = await createClient()

  const { data: existing } = await supabase
    .from('order_items')
    .select('id')
    .eq('id', itemId)
    .eq('order_id', orderId)
    .maybeSingle()

  if (!existing) throw new AppError('NOT_FOUND', 'Order item not found', 404)

  const { error } = await supabase.rpc('resolve_order_item_return', {
    p_order_item_id: itemId,
    p_disposition: input.disposition,
    p_reason: input.reason ?? null,
  })

  if (error) throw mapOrderError(error, 'Failed to resolve return disposition')

  return getOrderById(orderId)
}

export async function createOrderTransaction(
  orderId: string,
  input: z.infer<typeof createOrderTransactionSchema>
) {
  const supabase = await createClient()

  const { error } = await supabase.from('order_transactions').insert({
    order_id: orderId,
    source: input.source,
    direction: input.direction,
    amount: input.amount,
    reference_number: input.reference_number ?? null,
    status: input.status ?? 'verified',
    notes: input.notes ?? null,
  })

  if (error) throw mapOrderError(error, 'Failed to record transaction')

  return getOrderById(orderId)
}
