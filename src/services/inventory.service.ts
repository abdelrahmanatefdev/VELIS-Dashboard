import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type {
  AdjustInventoryInput,
  ListInventoryQuery,
  ListMovementsQuery,
} from '@/lib/validations/inventory.schema'

function mapInventoryError(
  error: PostgrestError,
  fallbackMessage: string
): AppError {
  if (error.code === 'P0001') {
    if (error.message.toLowerCase().includes('insufficient')) {
      return new AppError('INSUFFICIENT_STOCK', error.message, 400)
    }
    return new AppError('BUSINESS_RULE_VIOLATION', error.message, 400)
  }

  if (error.code === '23514' || error.code === '23503') {
    return new AppError('VALIDATION_ERROR', error.message, 400)
  }

  if (error.code === '42501') {
    return new AppError(
      'PERMISSION_DENIED',
      'Database permission denied. Ensure the latest Supabase migration has been pushed.',
      403
    )
  }

  return new AppError('DATABASE_ERROR', fallbackMessage, 500, {
    code: error.code,
    message: error.message,
  })
}

type ProductInfo = {
  id: string
  name: string
  image_url: string | null
  default_selling_price: number
}

async function fetchProductsMap(productIds: string[]) {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)))
  const map = new Map<string, ProductInfo>()
  if (uniqueIds.length === 0) return map

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('products')
    .select('id, name, image_url, default_selling_price')
    .in('id', uniqueIds)

  if (error) {
    throw mapInventoryError(error, 'Failed to fetch related products')
  }

  for (const p of data ?? []) {
    map.set(p.id, p)
  }
  return map
}

export async function listInventory(query: ListInventoryQuery) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('inventory_available_stock')
    .select(
      `
      id,
      product_variant_id,
      on_hand_quantity,
      damaged_quantity,
      under_repair_quantity,
      available_quantity,
      updated_at,
      variant:product_variants!inner(
        id,
        sku,
        is_active,
        product_id,
        size:product_sizes(id, name),
        color:product_colors(id, name, hex_code)
      )
      `
    )
    .order('updated_at', { ascending: false })

  if (error) {
    throw mapInventoryError(error, 'Failed to fetch inventory balances')
  }

  type RawVariant = {
    id: string
    sku: string
    is_active: boolean
    product_id: string
    size: { id: string; name: string } | null
    color: { id: string; name: string; hex_code: string | null } | null
  }

  const rawRows = data ?? []
  const productsMap = await fetchProductsMap(
    rawRows.map((r) => (r.variant as unknown as RawVariant).product_id)
  )

  let rows = rawRows.map((row) => {
    const v = row.variant as unknown as RawVariant
    const product = productsMap.get(v.product_id) ?? {
      id: v.product_id,
      name: 'Unknown Product',
      image_url: null,
      default_selling_price: 0,
    }
    return {
      ...row,
      variant: {
        ...v,
        product,
      },
    }
  })

  if (query.product_id) {
    rows = rows.filter((r) => r.variant.product_id === query.product_id)
  }

  if (query.search) {
    const q = query.search.toLowerCase()
    rows = rows.filter(
      (r) =>
        r.variant.sku.toLowerCase().includes(q) ||
        r.variant.product.name.toLowerCase().includes(q) ||
        (r.variant.size?.name.toLowerCase().includes(q) ?? false) ||
        (r.variant.color?.name.toLowerCase().includes(q) ?? false)
    )
  }

  const summary = rows.reduce(
    (acc, r) => {
      acc.on_hand_quantity += r.on_hand_quantity ?? 0
      acc.available_quantity += r.available_quantity ?? 0
      acc.damaged_quantity += r.damaged_quantity ?? 0
      acc.under_repair_quantity += r.under_repair_quantity ?? 0
      return acc
    },
    {
      on_hand_quantity: 0,
      available_quantity: 0,
      damaged_quantity: 0,
      under_repair_quantity: 0,
      variant_count: rows.length,
    }
  )

  const total = rows.length
  const from = (query.page - 1) * query.limit
  const paged = rows.slice(from, from + query.limit)

  return {
    items: paged,
    summary,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total ? Math.ceil(total / query.limit) : 0,
    },
  }
}

export async function getVariantInventory(variantId: string) {
  const supabase = await createClient()

  const { data: variant, error: variantError } = await supabase
    .from('product_variants')
    .select(
      'id, sku, is_active, product_id, size:product_sizes(id, name), color:product_colors(id, name, hex_code)'
    )
    .eq('id', variantId)
    .maybeSingle()

  if (variantError) {
    throw mapInventoryError(variantError, 'Failed to fetch product variant')
  }
  if (!variant) {
    throw new AppError('VARIANT_NOT_FOUND', 'Product variant not found', 404)
  }

  const [productsMap, balanceRes, layersRes] = await Promise.all([
    fetchProductsMap([variant.product_id]),
    supabase
      .from('inventory_available_stock')
      .select('*')
      .eq('product_variant_id', variantId)
      .maybeSingle(),
    supabase
      .from('stock_layers')
      .select(
        '*, batch_item:stock_batch_items(id, stock_batch_id, batch:stock_batches(id, batch_number, status))'
      )
      .eq('product_variant_id', variantId)
      .order('received_at', { ascending: true })
      .order('created_at', { ascending: true }),
  ])

  if (balanceRes.error) {
    throw mapInventoryError(balanceRes.error, 'Failed to fetch variant balance')
  }
  if (layersRes.error) {
    throw mapInventoryError(layersRes.error, 'Failed to fetch stock layers')
  }

  return {
    variant: {
      ...variant,
      product: productsMap.get(variant.product_id) ?? null,
    },
    balance: balanceRes.data ?? {
      product_variant_id: variantId,
      on_hand_quantity: 0,
      damaged_quantity: 0,
      under_repair_quantity: 0,
      available_quantity: 0,
    },
    layers: (layersRes.data ?? []).map((layer) => ({
      ...layer,
      available_quantity:
        layer.remaining_quantity -
        layer.damaged_quantity -
        layer.under_repair_quantity,
    })),
  }
}

export async function listInventoryMovements(query: ListMovementsQuery) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1

  let dbQuery = supabase
    .from('inventory_movements')
    .select(
      '*, variant:product_variants(id, sku, product_id, size:product_sizes(id, name), color:product_colors(id, name, hex_code))',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to)

  if (query.product_variant_id) {
    dbQuery = dbQuery.eq('product_variant_id', query.product_variant_id)
  }

  if (query.movement_type) {
    dbQuery = dbQuery.eq('movement_type', query.movement_type)
  }

  const { data, error, count } = await dbQuery

  if (error) {
    throw mapInventoryError(error, 'Failed to fetch inventory movements')
  }

  type RawMovementVariant = {
    id: string
    sku: string
    product_id: string
    size: { id: string; name: string } | null
    color: { id: string; name: string; hex_code: string | null } | null
  } | null

  const rawItems = data ?? []
  const productIds = rawItems
    .map((m) => (m.variant as unknown as RawMovementVariant)?.product_id ?? '')
    .filter(Boolean)
  const productsMap = await fetchProductsMap(productIds)

  const items = rawItems.map((m) => {
    const v = m.variant as unknown as RawMovementVariant
    return {
      ...m,
      variant: v
        ? {
            ...v,
            product: productsMap.get(v.product_id) ?? null,
          }
        : null,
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

export async function adjustInventory(input: AdjustInventoryInput) {
  const supabase = await createClient()

  const { data: movementId, error } = await supabase.rpc('adjust_stock_layer', {
    p_stock_layer_id: input.stock_layer_id,
    p_action: input.action,
    p_quantity: input.quantity,
    p_reason: input.reason ?? null,
  })

  if (error) {
    throw mapInventoryError(error, 'Failed to adjust inventory')
  }

  return { movement_id: movementId }
}
