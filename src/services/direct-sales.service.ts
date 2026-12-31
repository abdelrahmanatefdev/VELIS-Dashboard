import type { PostgrestError } from '@supabase/supabase-js'
import type { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type { directSaleInputSchema, directSalesQuerySchema } from '@/lib/validations/direct-sale.schema'

type RawVariant = {
  id: string
  sku: string
  product_id: string
  is_active: boolean
  size: { name: string } | null
  color: { name: string } | null
}
type RawSale = {
  id: string
  order_number: string
  direct_sale_status: 'draft' | 'completed'
  direct_sale_date: string | null
  financial_status: 'paid' | 'unpaid' | string
  customer_name: string | null
  customer_phone: string | null
  notes: string | null
  created_at: string
  total_order_price: number | string
  items: Array<{
    id: string
    variant_id: string | null
    item_name: string | null
    sku_snapshot: string | null
    quantity: number | string
    unit_selling_price: number | string
    unit_cost_expense: number | string
    variant: {
      id: string
      sku: string
      product_id: string
      size: { name: string } | null
      color: { name: string } | null
    } | null
  }>
}

export async function listDirectSales(query: z.infer<typeof directSalesQuerySchema>) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1

  let salesQuery = supabase
    .from('shopify_orders')
    .select('id, order_number, direct_sale_status, direct_sale_date, financial_status, customer_name, customer_phone, notes, created_at, total_order_price, items:order_items(id, variant_id, item_name, sku_snapshot, quantity, unit_selling_price, unit_cost_expense, variant:product_variants(id, sku, product_id, size:product_sizes(name), color:product_colors(name)))', { count: 'exact' })
    .eq('order_source', 'direct')
    .order('direct_sale_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (query.status) salesQuery = salesQuery.eq('direct_sale_status', query.status)

  const [salesResult, variantsResult, accountsResult] = await Promise.all([
    salesQuery,
    supabase.from('inventory_available_stock').select('product_variant_id, available_quantity, variant:product_variants!inner(id, sku, product_id, is_active, size:product_sizes(name), color:product_colors(name))').gt('available_quantity', 0),
    supabase.from('financial_accounts').select('id, name').eq('is_active', true).in('name', ['Cash', 'Visa']).order('name'),
  ])
  if (salesResult.error) throw mapDirectSaleError(salesResult.error)
  if (variantsResult.error) throw mapDirectSaleError(variantsResult.error)
  if (accountsResult.error) throw mapDirectSaleError(accountsResult.error)

  const rawVariants = (variantsResult.data ?? []) as unknown as Array<{ product_variant_id: string; available_quantity: number; variant: RawVariant }>
  const productIds = [...new Set(rawVariants.filter((row) => row.variant.is_active).map((row) => row.variant.product_id))]
  const productMap = new Map<string, { name: string; default_selling_price: number }>()
  if (productIds.length) {
    const { data: products, error } = await supabase.from('products').select('id, name, default_selling_price').in('id', productIds).eq('is_active', true)
    if (error) throw mapDirectSaleError(error)
    for (const product of products ?? []) productMap.set(product.id, { name: product.name, default_selling_price: Number(product.default_selling_price) || 0 })
  }

  const variants = rawVariants.flatMap((row) => {
    const product = productMap.get(row.variant.product_id)
    if (!row.variant.is_active || !product) return []
    return [{
      id: row.variant.id,
      sku: row.variant.sku,
      product_id: row.variant.product_id,
      product_name: product.name,
      size_name: row.variant.size?.name ?? null,
      color_name: row.variant.color?.name ?? null,
      default_selling_price: product.default_selling_price,
      available_quantity: row.available_quantity,
    }]
  }).sort((a, b) => `${a.product_name} ${a.size_name} ${a.color_name}`.localeCompare(`${b.product_name} ${b.size_name} ${b.color_name}`))

  const orders = (salesResult.data ?? []) as unknown as RawSale[]
  const saleProductIds = [...new Set(orders.flatMap((order) => order.items.map((item) => item.variant?.product_id).filter((id): id is string => Boolean(id))))]
  const saleProductMap = new Map<string, string>()
  if (saleProductIds.length) {
    const { data: products, error } = await supabase.from('products').select('id, name').in('id', saleProductIds)
    if (error) throw mapDirectSaleError(error)
    for (const product of products ?? []) saleProductMap.set(product.id, product.name)
  }
  const sales = orders.map((order) => ({
    ...order,
    total_order_price: Number(order.total_order_price) || 0,
    items: order.items.map((item) => ({
      ...item,
      quantity: Number(item.quantity) || 0,
      unit_selling_price: Number(item.unit_selling_price) || 0,
      unit_cost_expense: Number(item.unit_cost_expense) || 0,
      variant: item.variant ? { ...item.variant, product_name: saleProductMap.get(item.variant.product_id) ?? null } : null,
    })),
  }))

  return {
    sales,
    variants,
    accounts: accountsResult.data ?? [],
    meta: { page: query.page, limit: query.limit, total: salesResult.count ?? 0, totalPages: salesResult.count ? Math.ceil(salesResult.count / query.limit) : 0 },
  }
}

export async function saveDirectSale(input: z.infer<typeof directSaleInputSchema>) {
  const supabase = await createClient()
  const args = {
    p_order_id: input.id ?? null,
    p_customer_name: input.customer_name || null,
    p_customer_phone: input.customer_phone || null,
    p_notes: input.notes || null,
    p_financial_account_id: input.financial_account_id ?? null,
    p_complete: input.status === 'completed',
    p_items: input.items,
    p_sale_date: input.sale_date,
  }
  const result = await supabase.rpc('save_direct_sale_with_payment_status', {
    ...args,
    p_paid: input.status === 'completed' && input.payment_status === 'paid',
  })
  const { data, error } = result
  if (error) throw mapDirectSaleError(error)
  return { id: data as string }
}

export async function setDirectSalePaymentStatus(
  id: string,
  paid: boolean,
  financialAccountId?: string
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_direct_sale_payment_status', {
    p_order_id: id,
    p_paid: paid,
    p_financial_account_id: financialAccountId ?? null,
  })
  if (error) throw mapDirectSaleError(error)
  return { id, financial_status: paid ? 'paid' : 'unpaid' }
}

export async function deleteDirectSale(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_direct_sale', { p_order_id: id })
  if (error) throw mapDirectSaleError(error)
  return { id }
}

function mapDirectSaleError(error: PostgrestError): AppError {
  if (error.code === 'P0001') return new AppError('BUSINESS_RULE_VIOLATION', error.message, 400)
  if (error.code === '23514' || error.code === '23503' || error.code === '22P02') return new AppError('VALIDATION_ERROR', error.message, 400)
  if (error.code === '42501') return new AppError('PERMISSION_DENIED', 'Database permission denied. Ensure your account has manager access and the latest migration is applied.', 403)
  return new AppError('DATABASE_ERROR', 'Unable to load or save direct sales.', 500, { code: error.code, message: error.message })
}
