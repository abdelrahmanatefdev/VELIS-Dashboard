import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/api/response'
import type {
  CreateColorInput,
  CreateProductInput,
  CreateSizeInput,
  ListProductsQuery,
  UpdateColorInput,
  UpdateProductInput,
  UpdateSizeInput,
  UpdateVariantInput,
} from '@/lib/validations/product.schema'

function mapSupabaseError(error: PostgrestError, fallbackMessage: string): AppError {
  if (error.code === 'PGRST116') {
    return new AppError('NOT_FOUND', 'Resource not found', 404)
  }

  if (error.code === 'P0002') {
    return new AppError('NOT_FOUND', 'Product size or color not found', 404)
  }

  if (error.code === 'P0001') {
    return new AppError('PRODUCT_ATTRIBUTE_IN_USE', error.message, 409)
  }

  if (error.code === '23505') {
    const details = `${error.message} ${error.details ?? ''}`
    if (details.includes('uq_products_product_code')) {
      return new AppError(
        'DUPLICATE_PRODUCT_CODE',
        'A product with this product code already exists',
        409
      )
    }
    if (details.includes('uq_product_size_name')) {
      return new AppError(
        'DUPLICATE_SIZE',
        'A size with this name already exists for this product',
        409
      )
    }
    if (details.includes('uq_product_color_name')) {
      return new AppError(
        'DUPLICATE_COLOR',
        'A color with this name already exists for this product',
        409
      )
    }
    if (details.includes('sku')) {
      return new AppError(
        'DUPLICATE_SKU',
        'A variant with this SKU already exists',
        409
      )
    }
    return new AppError('CONFLICT', 'Resource already exists', 409)
  }

  if (error.code === '23514') {
    return new AppError('VALIDATION_ERROR', error.message, 400)
  }

  if (error.code === '23503') {
    return new AppError('INVALID_REFERENCE', error.message, 400)
  }

  return new AppError('DATABASE_ERROR', fallbackMessage, 500, {
    code: error.code,
    message: error.message,
  })
}

async function ensureProductExists(productId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('products')
    .select('id')
    .eq('id', productId)
    .maybeSingle()

  if (error) {
    throw mapSupabaseError(error, 'Failed to verify product')
  }

  if (!data) {
    throw new AppError('PRODUCT_NOT_FOUND', 'Product not found', 404)
  }
}

export async function listProducts(query: ListProductsQuery) {
  const supabase = await createClient()
  const from = (query.page - 1) * query.limit
  const to = from + query.limit - 1

  let dbQuery = supabase
    .from('products')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)

  if (query.is_active !== undefined) {
    dbQuery = dbQuery.eq('is_active', query.is_active)
  }

  if (query.search) {
    dbQuery = dbQuery.ilike('name', `%${query.search}%`)
  }

  const { data, error, count } = await dbQuery

  if (error) {
    throw mapSupabaseError(error, 'Failed to fetch products')
  }

  return {
    items: data ?? [],
    meta: {
      page: query.page,
      limit: query.limit,
      total: count ?? 0,
      totalPages: count ? Math.ceil(count / query.limit) : 0,
    },
  }
}

export async function getProductById(productId: string) {
  const supabase = await createClient()

  const { data: product, error: productError } = await supabase
    .from('products')
    .select('*')
    .eq('id', productId)
    .maybeSingle()

  if (productError) {
    throw mapSupabaseError(productError, 'Failed to fetch product')
  }

  if (!product) {
    throw new AppError('PRODUCT_NOT_FOUND', 'Product not found', 404)
  }

  const [sizesResult, colorsResult, variantsResult] = await Promise.all([
    supabase
      .from('product_sizes')
      .select('*')
      .eq('product_id', productId)
      .order('created_at', { ascending: true }),
    supabase
      .from('product_colors')
      .select('*')
      .eq('product_id', productId)
      .order('created_at', { ascending: true }),
    supabase
      .from('product_variants')
      .select(
        '*, size:product_sizes(id, name, is_active), color:product_colors(id, name, hex_code, is_active)'
      )
      .eq('product_id', productId)
      .order('created_at', { ascending: true }),
  ])

  if (sizesResult.error) {
    throw mapSupabaseError(sizesResult.error, 'Failed to fetch product sizes')
  }
  if (colorsResult.error) {
    throw mapSupabaseError(colorsResult.error, 'Failed to fetch product colors')
  }
  if (variantsResult.error) {
    throw mapSupabaseError(
      variantsResult.error,
      'Failed to fetch product variants'
    )
  }

  const variants = variantsResult.data ?? []
  const variantIds = variants.map((variant) => variant.id)
  let variantsInBatches = new Set<string>()

  if (variantIds.length > 0) {
    const batchItemsResult = await supabase
      .from('stock_batch_items')
      .select('product_variant_id')
      .in('product_variant_id', variantIds)

    if (batchItemsResult.error) {
      throw mapSupabaseError(
        batchItemsResult.error,
        'Failed to check variant stock batch usage'
      )
    }

    variantsInBatches = new Set(
      (batchItemsResult.data ?? []).map((item) => item.product_variant_id)
    )
  }

  return {
    ...product,
    sizes: (sizesResult.data ?? []).map((size) => ({
      ...size,
      can_delete: !variants.some(
        (variant) =>
          variant.product_size_id === size.id && variantsInBatches.has(variant.id)
      ),
    })),
    colors: (colorsResult.data ?? []).map((color) => ({
      ...color,
      can_delete: !variants.some(
        (variant) =>
          variant.product_color_id === color.id && variantsInBatches.has(variant.id)
      ),
    })),
    variants,
  }
}

export async function createProduct(input: CreateProductInput) {
  const supabase = await createClient()

  const { data: product, error: productError } = await supabase
    .from('products')
    .insert({
      name: input.name,
      product_code: input.product_code,
      description: input.description ?? null,
      default_selling_price: input.default_selling_price,
      image_url: input.image_url ?? null,
      is_active: input.is_active ?? true,
    })
    .select('*')
    .single()

  if (productError) {
    console.error('Supabase product error:', {
      code: productError.code,
      message: productError.message,
      details: productError.details,
      hint: productError.hint,
    })

    throw mapSupabaseError(productError, 'Failed to create product')
  }
  try {
    if (input.sizes && input.sizes.length > 0) {
      const { error: sizesError } = await supabase
        .from('product_sizes')
        .insert(
          input.sizes.map((size) => ({
            product_id: product.id,
            name: size.name,
            is_active: size.is_active ?? true,
          }))
        )

      if (sizesError) {
        throw mapSupabaseError(sizesError, 'Failed to create product sizes')
      }
    }

    if (input.colors && input.colors.length > 0) {
      const { error: colorsError } = await supabase
        .from('product_colors')
        .insert(
          input.colors.map((color) => ({
            product_id: product.id,
            name: color.name,
            hex_code: color.hex_code ?? null,
            is_active: color.is_active ?? true,
          }))
        )

      if (colorsError) {
        throw mapSupabaseError(colorsError, 'Failed to create product colors')
      }
    }
  } catch (err) {
    // Clean up partially created product records so creation stays atomic
    await supabase.from('product_variants').delete().eq('product_id', product.id)
    await supabase.from('product_sizes').delete().eq('product_id', product.id)
    await supabase.from('product_colors').delete().eq('product_id', product.id)
    await supabase.from('products').delete().eq('id', product.id)
    throw err
  }

  return getProductById(product.id)
}

export async function updateProduct(
  productId: string,
  input: UpdateProductInput
) {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.name !== undefined) updates.name = input.name
  if (input.product_code !== undefined) updates.product_code = input.product_code
  if (input.description !== undefined) updates.description = input.description
  if (input.default_selling_price !== undefined) {
    updates.default_selling_price = input.default_selling_price
  }
  if (input.image_url !== undefined) updates.image_url = input.image_url
  if (input.is_active !== undefined) updates.is_active = input.is_active

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', productId)
    .select('*')
    .maybeSingle()

  if (error) {
    throw mapSupabaseError(error, 'Failed to update product')
  }

  if (!data) {
    throw new AppError('PRODUCT_NOT_FOUND', 'Product not found', 404)
  }

  return data
}

export async function updateProductStatus(
  productId: string,
  isActive: boolean
) {
  return updateProduct(productId, { is_active: isActive })
}

export async function listProductSizes(productId: string) {
  await ensureProductExists(productId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('product_sizes')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: true })

  if (error) {
    throw mapSupabaseError(error, 'Failed to fetch product sizes')
  }

  return data ?? []
}

export async function createProductSize(
  productId: string,
  input: CreateSizeInput
) {
  await ensureProductExists(productId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('product_sizes')
    .insert({
      product_id: productId,
      name: input.name,
      is_active: input.is_active ?? true,
    })
    .select('*')
    .single()

  if (error) {
    throw mapSupabaseError(error, 'Failed to create product size')
  }

  return data
}

export async function updateProductSize(
  productId: string,
  sizeId: string,
  input: UpdateSizeInput
) {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.name !== undefined) updates.name = input.name
  if (input.is_active !== undefined) updates.is_active = input.is_active

  const { data, error } = await supabase
    .from('product_sizes')
    .update(updates)
    .eq('id', sizeId)
    .eq('product_id', productId)
    .select('*')
    .maybeSingle()

  if (error) {
    throw mapSupabaseError(error, 'Failed to update product size')
  }

  if (!data) {
    throw new AppError('SIZE_NOT_FOUND', 'Product size not found', 404)
  }

  return data
}

export async function deleteProductSize(productId: string, sizeId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_product_attribute', {
    p_product_id: productId,
    p_attribute_id: sizeId,
    p_attribute_type: 'size',
  })

  if (error) {
    throw mapSupabaseError(error, 'Failed to delete product size')
  }

  return { id: sizeId }
}

export async function listProductColors(productId: string) {
  await ensureProductExists(productId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('product_colors')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: true })

  if (error) {
    throw mapSupabaseError(error, 'Failed to fetch product colors')
  }

  return data ?? []
}

export async function createProductColor(
  productId: string,
  input: CreateColorInput
) {
  await ensureProductExists(productId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('product_colors')
    .insert({
      product_id: productId,
      name: input.name,
      hex_code: input.hex_code ?? null,
      is_active: input.is_active ?? true,
    })
    .select('*')
    .single()

  if (error) {
    throw mapSupabaseError(error, 'Failed to create product color')
  }

  return data
}

export async function updateProductColor(
  productId: string,
  colorId: string,
  input: UpdateColorInput
) {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.name !== undefined) updates.name = input.name
  if (input.hex_code !== undefined) updates.hex_code = input.hex_code
  if (input.is_active !== undefined) updates.is_active = input.is_active

  const { data, error } = await supabase
    .from('product_colors')
    .update(updates)
    .eq('id', colorId)
    .eq('product_id', productId)
    .select('*')
    .maybeSingle()

  if (error) {
    throw mapSupabaseError(error, 'Failed to update product color')
  }

  if (!data) {
    throw new AppError('COLOR_NOT_FOUND', 'Product color not found', 404)
  }

  return data
}

export async function deleteProductColor(productId: string, colorId: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_product_attribute', {
    p_product_id: productId,
    p_attribute_id: colorId,
    p_attribute_type: 'color',
  })

  if (error) {
    throw mapSupabaseError(error, 'Failed to delete product color')
  }

  return { id: colorId }
}

export async function listProductVariants(productId: string) {
  await ensureProductExists(productId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('product_variants')
    .select(
      '*, size:product_sizes(id, name, is_active), color:product_colors(id, name, hex_code, is_active)'
    )
    .eq('product_id', productId)
    .order('created_at', { ascending: true })

  if (error) {
    throw mapSupabaseError(error, 'Failed to fetch product variants')
  }

  return data ?? []
}

export async function updateProductVariant(
  productId: string,
  variantId: string,
  input: UpdateVariantInput
) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('product_variants')
    .update({ is_active: input.is_active })
    .eq('id', variantId)
    .eq('product_id', productId)
    .select(
      '*, size:product_sizes(id, name, is_active), color:product_colors(id, name, hex_code, is_active)'
    )
    .maybeSingle()

  if (error) {
    throw mapSupabaseError(error, 'Failed to update product variant')
  }

  if (!data) {
    throw new AppError('VARIANT_NOT_FOUND', 'Product variant not found', 404)
  }

  return data
}
