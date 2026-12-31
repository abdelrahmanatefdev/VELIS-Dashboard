import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type {
  BatchCostInput,
  BatchExpenseInput,
  CreateStockBatchInput,
  ListStockBatchesQuery,
  UpdateStockBatchInput,
} from '@/lib/validations/stock.schema'

function mapStockError(error: PostgrestError, fallbackMessage: string): AppError {
  if (error.code === 'PGRST116') {
    return new AppError('BATCH_NOT_FOUND', 'Stock batch not found', 404)
  }

  if (error.code === 'P0002') {
    return new AppError('BATCH_NOT_FOUND', 'Stock batch not found', 404)
  }

  if (error.code === 'P0001') {
    return new AppError('BUSINESS_RULE_VIOLATION', error.message, 400)
  }

  if (error.code === '23505') {
    const details = `${error.message} ${error.details ?? ''}`
    if (details.includes('uq_product_batch_number')) {
      return new AppError(
        'DUPLICATE_BATCH_NUMBER',
        'A stock batch with this batch number already exists for this product',
        409
      )
    }
    return new AppError('CONFLICT', 'Resource already exists', 409)
  }

  if (error.code === '23503' || error.code === '23514') {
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

export async function listStockBatches(query: ListStockBatchesQuery) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1

  let dbQuery = supabase
    .from('stock_batches')
    .select(
      '*, product:products(id, name, image_url, default_selling_price), costs:stock_batch_costs(amount), expenses:stock_batch_expenses(amount)',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to)

  if (query.product_id) {
    dbQuery = dbQuery.eq('product_id', query.product_id)
  }

  if (query.status) {
    dbQuery = dbQuery.eq('status', query.status)
  }

  if (query.search) {
    dbQuery = dbQuery.ilike('batch_number', `%${query.search}%`)
  }

  const { data, error, count } = await dbQuery

  if (error) {
    throw mapStockError(error, 'Failed to fetch stock batches')
  }

  const batchIds = (data ?? []).map((batch) => batch.id)
  const { data: batchItems, error: batchItemsError } = batchIds.length
    ? await supabase.from('stock_batch_items').select('id, stock_batch_id').in('stock_batch_id', batchIds)
    : { data: [], error: null }
  if (batchItemsError) {
    throw mapStockError(batchItemsError, 'Failed to load sold quantities')
  }

  const itemToBatch = new Map(
    (batchItems ?? []).map((item) => [item.id, item.stock_batch_id])
  )
  const batchIdByLayer = new Map<string, string>()
  if (itemToBatch.size) {
    const { data: layers, error: layersError } = await supabase
      .from('stock_layers')
      .select('id, stock_batch_item_id')
      .in('stock_batch_item_id', [...itemToBatch.keys()])
    if (layersError) {
      throw mapStockError(layersError, 'Failed to load sold quantities')
    }
    for (const layer of layers ?? []) {
      const batchId = itemToBatch.get(layer.stock_batch_item_id)
      if (batchId) batchIdByLayer.set(layer.id, batchId)
    }
  }

  const soldPiecesByBatch = new Map<string, number>()
  if (batchIdByLayer.size) {
    const { data: allocations, error: allocationsError } = await supabase
      .from('order_item_stock_allocations')
      .select('stock_layer_id, quantity')
      .in('stock_layer_id', [...batchIdByLayer.keys()])
    if (allocationsError) {
      throw mapStockError(allocationsError, 'Failed to load sold quantities')
    }
    for (const allocation of allocations ?? []) {
      const batchId = batchIdByLayer.get(allocation.stock_layer_id)
      if (batchId) {
        soldPiecesByBatch.set(
          batchId,
          (soldPiecesByBatch.get(batchId) ?? 0) + allocation.quantity
        )
      }
    }
  }

  const items = (data ?? []).map((batch) => {
    const costs = (batch.costs as Array<{ amount: number }> | null) ?? []
    const expenses = (batch.expenses as Array<{ amount: number }> | null) ?? []
    const totalProductionCost = costs.reduce((sum, c) => sum + Number(c.amount), 0)
    const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount), 0)
    const totalBatchCost = totalProductionCost + totalExpenses
    const costPerPiece =
      batch.total_pieces > 0 ? totalBatchCost / batch.total_pieces : 0

    const soldPieces = soldPiecesByBatch.get(batch.id) ?? 0
    const defaultSellingPrice = Number(batch.product?.default_selling_price) || 0

    return {
      id: batch.id,
      product_id: batch.product_id,
      batch_number: batch.batch_number,
      production_date: batch.production_date,
      received_date: batch.received_date,
      total_pieces: batch.total_pieces,
      sold_pieces: soldPieces,
      sold_pieces_value: soldPieces * defaultSellingPrice,
      status: batch.status,
      notes: batch.notes,
      created_at: batch.created_at,
      updated_at: batch.updated_at,
      product: batch.product,
      cost_summary: {
        total_production_cost: totalProductionCost,
        total_expenses: totalExpenses,
        total_batch_cost: totalBatchCost,
        cost_per_piece: Number(costPerPiece.toFixed(4)),
      },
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

export async function getStockBatchById(batchId: string) {
  const supabase = await createClient()

  const { data: batch, error: batchError } = await supabase
    .from('stock_batches')
    .select('*, product:products(id, name, image_url, default_selling_price)')
    .eq('id', batchId)
    .maybeSingle()

  if (batchError) {
    throw mapStockError(batchError, 'Failed to fetch stock batch')
  }

  if (!batch) {
    throw new AppError('BATCH_NOT_FOUND', 'Stock batch not found', 404)
  }

  const [itemsRes, costsRes, expensesRes, historyRes] = await Promise.all([
    supabase
      .from('stock_batch_items')
      .select(
        '*, variant:product_variants(id, sku, size:product_sizes(id, name), color:product_colors(id, name, hex_code))'
      )
      .eq('stock_batch_id', batchId)
      .order('created_at', { ascending: true }),
    supabase
      .from('stock_batch_costs')
      .select('*')
      .eq('stock_batch_id', batchId)
      .order('cost_type', { ascending: true }),
    supabase
      .from('stock_batch_expenses')
      .select('*')
      .eq('stock_batch_id', batchId)
      .order('created_at', { ascending: true }),
    supabase
      .from('stock_batch_cost_history')
      .select('*')
      .eq('stock_batch_id', batchId)
      .order('changed_at', { ascending: false }),
  ])

  if (itemsRes.error) {
    throw mapStockError(itemsRes.error, 'Failed to fetch batch items')
  }
  if (costsRes.error) {
    throw mapStockError(costsRes.error, 'Failed to fetch batch costs')
  }
  if (expensesRes.error) {
    throw mapStockError(expensesRes.error, 'Failed to fetch batch expenses')
  }
  if (historyRes.error) {
    throw mapStockError(historyRes.error, 'Failed to fetch cost history')
  }

  const costs = costsRes.data ?? []
  const expenses = expensesRes.data ?? []
  const totalProductionCost = costs.reduce((sum, c) => sum + Number(c.amount), 0)
  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount), 0)
  const totalBatchCost = totalProductionCost + totalExpenses
  const costPerPiece =
    batch.total_pieces > 0 ? totalBatchCost / batch.total_pieces : 0

  return {
    ...batch,
    items: itemsRes.data ?? [],
    costs,
    expenses,
    cost_history: historyRes.data ?? [],
    cost_summary: {
      total_production_cost: totalProductionCost,
      total_expenses: totalExpenses,
      total_batch_cost: totalBatchCost,
      cost_per_piece: Number(costPerPiece.toFixed(4)),
    },
  }
}

export async function deleteDraftStockBatch(batchId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_draft_stock_batch', {
    p_batch_id: batchId,
  })

  if (error) {
    throw mapStockError(error, 'Failed to delete stock batch')
  }

  return { id: batchId }
}

export async function createStockBatch(input: CreateStockBatchInput) {
  const supabase = await createClient()

  const { data: product, error: productErr } = await supabase
    .from('products')
    .select('id')
    .eq('id', input.product_id)
    .maybeSingle()

  if (productErr) {
    throw mapStockError(productErr, 'Failed to verify product')
  }
  if (!product) {
    throw new AppError('PRODUCT_NOT_FOUND', 'Product not found', 404)
  }

  const { data: batch, error: batchError } = await supabase
    .from('stock_batches')
    .insert({
      product_id: input.product_id,
      batch_number: input.batch_number,
      production_date: input.production_date ?? null,
      received_date: input.received_date ?? null,
      notes: input.notes ?? null,
    })
    .select('*')
    .single()

  if (batchError) {
    throw mapStockError(batchError, 'Failed to create stock batch')
  }

  try {
    const { error: itemsError } = await supabase
      .from('stock_batch_items')
      .insert(
        input.items.map((item) => ({
          stock_batch_id: batch.id,
          product_id: input.product_id,
          product_variant_id: item.product_variant_id,
          quantity: item.quantity,
        }))
      )

    if (itemsError) {
      throw mapStockError(itemsError, 'Failed to add batch items')
    }

    if (input.costs && input.costs.length > 0) {
      const { error: costsError } = await supabase
        .from('stock_batch_costs')
        .insert(
          input.costs.map((cost) => ({
            stock_batch_id: batch.id,
            cost_type: cost.cost_type,
            amount: cost.amount,
          }))
        )

      if (costsError) {
        throw mapStockError(costsError, 'Failed to save batch costs')
      }
    }

    if (input.expenses && input.expenses.length > 0) {
      const { error: expensesError } = await supabase
        .from('stock_batch_expenses')
        .insert(
          input.expenses.map((expense) => ({
            stock_batch_id: batch.id,
            expense_type: expense.expense_type,
            description: expense.description ?? null,
            amount: expense.amount,
          }))
        )

      if (expensesError) {
        throw mapStockError(expensesError, 'Failed to save batch expenses')
      }
    }
  } catch (err) {
    await supabase.from('stock_batch_expenses').delete().eq('stock_batch_id', batch.id)
    await supabase.from('stock_batch_costs').delete().eq('stock_batch_id', batch.id)
    await supabase.from('stock_batch_items').delete().eq('stock_batch_id', batch.id)
    await supabase.from('stock_batches').delete().eq('id', batch.id)
    throw err
  }

  return getStockBatchById(batch.id)
}

export async function updateStockBatch(
  batchId: string,
  input: UpdateStockBatchInput
) {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.batch_number !== undefined) updates.batch_number = input.batch_number
  if (input.production_date !== undefined) {
    updates.production_date = input.production_date
  }
  if (input.received_date !== undefined) updates.received_date = input.received_date
  if (input.notes !== undefined) updates.notes = input.notes
  if (input.status !== undefined) updates.status = input.status

  const { data, error } = await supabase
    .from('stock_batches')
    .update(updates)
    .eq('id', batchId)
    .select('*')
    .maybeSingle()

  if (error) {
    throw mapStockError(error, 'Failed to update stock batch')
  }
  if (!data) {
    throw new AppError('BATCH_NOT_FOUND', 'Stock batch not found', 404)
  }

  return getStockBatchById(batchId)
}

export async function replaceBatchItems(
  batchId: string,
  items: Array<{ product_variant_id: string; quantity: number }>
) {
  const supabase = await createClient()

  const { error } = await supabase.rpc('replace_draft_stock_batch_items', {
    p_batch_id: batchId,
    p_items: items,
  })

  if (error) {
    throw mapStockError(error, 'Failed to update batch items')
  }

  return getStockBatchById(batchId)
}

export async function upsertBatchCost(batchId: string, input: BatchCostInput) {
  const supabase = await createClient()

  const { error } = await supabase.rpc('upsert_stock_batch_cost', {
    p_batch_id: batchId,
    p_cost_type: input.cost_type,
    p_amount: input.amount,
    p_change_reason: input.change_reason ?? null,
  })

  if (error) {
    throw mapStockError(error, 'Failed to save batch cost')
  }

  return getStockBatchById(batchId)
}

export async function addBatchExpense(
  batchId: string,
  input: BatchExpenseInput
) {
  const supabase = await createClient()

  const { error } = await supabase.rpc('add_stock_batch_expense', {
    p_batch_id: batchId,
    p_expense_type: input.expense_type,
    p_description: input.description ?? null,
    p_amount: input.amount,
    p_change_reason: input.change_reason ?? null,
  })

  if (error) {
    throw mapStockError(error, 'Failed to add batch expense')
  }

  return getStockBatchById(batchId)
}

export async function updateBatchExpense(
  batchId: string,
  expenseId: string,
  input: BatchExpenseInput
) {
  const supabase = await createClient()

  const { data: existing, error: fetchErr } = await supabase
    .from('stock_batch_expenses')
    .select('id')
    .eq('id', expenseId)
    .eq('stock_batch_id', batchId)
    .maybeSingle()

  if (fetchErr) {
    throw mapStockError(fetchErr, 'Failed to verify batch expense')
  }
  if (!existing) {
    throw new AppError('EXPENSE_NOT_FOUND', 'Batch expense not found', 404)
  }

  const { error } = await supabase.rpc('update_stock_batch_expense', {
    p_expense_id: expenseId,
    p_expense_type: input.expense_type,
    p_description: input.description ?? null,
    p_amount: input.amount,
    p_change_reason: input.change_reason ?? null,
  })

  if (error) {
    throw mapStockError(error, 'Failed to update batch expense')
  }

  return getStockBatchById(batchId)
}

export async function deleteBatchExpense(batchId: string, expenseId: string) {
  const supabase = await createClient()

  const { data: batch, error: batchErr } = await supabase
    .from('stock_batches')
    .select('status')
    .eq('id', batchId)
    .maybeSingle()

  if (batchErr) {
    throw mapStockError(batchErr, 'Failed to verify stock batch')
  }
  if (!batch) {
    throw new AppError('BATCH_NOT_FOUND', 'Stock batch not found', 404)
  }
  if (batch.status !== 'Draft') {
    throw new AppError(
      'BUSINESS_RULE_VIOLATION',
      'Confirmed or Closed batch expenses cannot be deleted; update the amount to 0 with a reason instead.',
      400
    )
  }

  const { error } = await supabase
    .from('stock_batch_expenses')
    .delete()
    .eq('id', expenseId)
    .eq('stock_batch_id', batchId)

  if (error) {
    throw mapStockError(error, 'Failed to delete batch expense')
  }

  return getStockBatchById(batchId)
}

export async function confirmStockBatch(batchId: string) {
  const supabase = await createClient()

  const { error } = await supabase.rpc('confirm_stock_batch', {
    p_batch_id: batchId,
  })

  if (error) {
    throw mapStockError(error, 'Failed to confirm stock batch')
  }

  return getStockBatchById(batchId)
}
