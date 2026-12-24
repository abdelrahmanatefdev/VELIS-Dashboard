'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'
import { compareSizeNames } from '@/lib/products/size-order'

type ProductSize = {
  id: string
  product_id: string
  name: string
  is_active: boolean
  created_at: string
  can_delete: boolean
}

type ProductColor = {
  id: string
  product_id: string
  name: string
  hex_code: string | null
  is_active: boolean
  created_at: string
  can_delete: boolean
}

type ProductVariant = {
  id: string
  product_id: string
  product_size_id: string
  product_color_id: string
  sku: string
  is_active: boolean
  created_at: string
  size: { id: string; name: string; is_active: boolean } | null
  color: {
    id: string
    name: string
    hex_code: string | null
    is_active: boolean
  } | null
}

type ProductDetail = {
  id: string
  name: string
  product_code: string | null
  description: string | null
  default_selling_price: number
  image_url: string | null
  is_active: boolean
  created_at: string
  updated_at: string
  sizes: ProductSize[]
  colors: ProductColor[]
  variants: ProductVariant[]
}

type VariantGroup = {
  key: string
  label: string
  hexCode?: string | null
  variants: ProductVariant[]
}

export default function ProductDetailManager({
  productId,
}: {
  productId: string
}) {
  const [product, setProduct] = useState<ProductDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Product edit form
  const [name, setName] = useState('')
  const [productCode, setProductCode] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [savingProduct, setSavingProduct] = useState(false)
  const [productMessage, setProductMessage] = useState('')
  const [productError, setProductError] = useState('')

  // Add size form
  const [newSizeName, setNewSizeName] = useState('')
  const [addingSize, setAddingSize] = useState(false)
  const [sizeError, setSizeError] = useState('')
  const [deletingSizeId, setDeletingSizeId] = useState<string | null>(null)
  const [editingSizeId, setEditingSizeId] = useState<string | null>(null)
  const [editingSizeName, setEditingSizeName] = useState('')
  const [savingSize, setSavingSize] = useState(false)

  // Add color form
  const [newColorName, setNewColorName] = useState('')
  const [newColorHex, setNewColorHex] = useState('#6D0B1E')
  const [addingColor, setAddingColor] = useState(false)
  const [colorError, setColorError] = useState('')
  const [deletingColorId, setDeletingColorId] = useState<string | null>(null)
  const [editingColorId, setEditingColorId] = useState<string | null>(null)
  const [editingColorName, setEditingColorName] = useState('')
  const [editingColorHex, setEditingColorHex] = useState('#6D0B1E')
  const [savingColor, setSavingColor] = useState(false)

  // Variants grouping & status state
  const [groupBy, setGroupBy] = useState<'size' | 'color'>('size')
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {}
  )
  const [savingVariantId, setSavingVariantId] = useState<string | null>(null)
  const [variantError, setVariantError] = useState('')

  const applyProductData = useCallback((data: ProductDetail) => {
    setProduct(data)
    setName(data.name)
    setProductCode(data.product_code ?? '')
    setDescription(data.description ?? '')
    setPrice(String(data.default_selling_price))
    setImageUrl(data.image_url ?? null)
    setIsActive(data.is_active)
  }, [])

  const fetchProduct = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const res = await fetch(`/api/products/${productId}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: ProductDetail
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success || !json.data) {
        setLoadError(
          getReadableApiError(json.error, 'Unable to load product details.')
        )
        return
      }

      applyProductData(json.data)
    } catch {
      setLoadError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setLoading(false)
    }
  }, [applyProductData, productId])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await fetch(`/api/products/${productId}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: ProductDetail
          error?: ApiErrorPayload
        }

        if (cancelled) return

        if (!res.ok || !json.success || !json.data) {
          setLoadError(
            getReadableApiError(json.error, 'Unable to load product details.')
          )
          return
        }

        setLoadError('')
        applyProductData(json.data)
      } catch {
        if (!cancelled) {
          setLoadError(
            'Unable to reach the server. Please check your connection and try again.'
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [applyProductData, productId])

  const groupedVariants = useMemo<VariantGroup[]>(() => {
    if (!product) return []
    const map = new Map<string, VariantGroup>()

    for (const v of product.variants) {
      const key =
        groupBy === 'size'
          ? `size:${v.product_size_id}`
          : `color:${v.product_color_id}`
      const label =
        groupBy === 'size'
          ? (v.size?.name ?? 'Unknown Size')
          : (v.color?.name ?? 'Unknown Color')
      const hexCode = groupBy === 'color' ? v.color?.hex_code : undefined

      let group = map.get(key)
      if (!group) {
        group = { key, label, hexCode, variants: [] }
        map.set(key, group)
      }
      group.variants.push(v)
    }

    return Array.from(map.values())
      .map((group) => ({
        ...group,
        variants: [...group.variants].sort((a, b) =>
          compareSizeNames(a.size?.name ?? '', b.size?.name ?? '')
        ),
      }))
      .sort((a, b) =>
        groupBy === 'size'
          ? compareSizeNames(a.label, b.label)
          : a.label.localeCompare(b.label)
      )
  }, [groupBy, product])

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setProductError('')
    setProductMessage('')
    setUploadingImage(true)

    try {
      const formData = new FormData()
      formData.append('file', file)

      const res = await fetch('/api/products/upload', {
        method: 'POST',
        body: formData,
      })
      const json = (await res.json()) as {
        success: boolean
        data?: { url: string }
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success || !json.data) {
        setProductError(
          getReadableApiError(json.error, 'Unable to upload product photo.')
        )
        return
      }

      setImageUrl(json.data.url)
      setProductMessage('Photo uploaded. Click "Save Changes" to apply.')
    } catch {
      setProductError(
        'Unable to upload photo. Please check your connection and try again.'
      )
    } finally {
      setUploadingImage(false)
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault()
    setProductError('')
    setProductMessage('')

    if (!name.trim()) {
      setProductError('Product name cannot be empty.')
      return
    }
    if (!productCode.trim()) {
      setProductError('Product code cannot be empty.')
      return
    }

    const numericPrice = Number(price)
    if (price === '' || Number.isNaN(numericPrice) || numericPrice < 0) {
      setProductError('Please enter a valid selling price (0 or greater).')
      return
    }

    setSavingProduct(true)
    try {
      const res = await fetch(`/api/products/${productId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          product_code: productCode.trim(),
          description: description.trim() ? description.trim() : null,
          default_selling_price: numericPrice,
          image_url: imageUrl,
          is_active: isActive,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setProductError(
          getReadableApiError(json.error, 'Unable to save product changes.')
        )
        return
      }

      setProductMessage('Product details saved and variant SKUs synced.')
      await fetchProduct()
    } catch {
      setProductError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setSavingProduct(false)
    }
  }

  async function handleAddSize(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = newSizeName.trim()
    if (!trimmed) {
      setSizeError('Please enter a size name.')
      return
    }

    setAddingSize(true)
    setSizeError('')
    try {
      const res = await fetch(`/api/products/${productId}/sizes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setSizeError(getReadableApiError(json.error, 'Unable to add size.'))
        return
      }

      setNewSizeName('')
      await fetchProduct()
    } catch {
      setSizeError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setAddingSize(false)
    }
  }

  async function handleDeleteSize(size: ProductSize) {
    if (!size.can_delete) return
    if (!window.confirm(`Hard delete size "${size.name}" and its unused variants?`)) return

    setDeletingSizeId(size.id)
    setSizeError('')
    try {
      const res = await fetch(`/api/products/${productId}/sizes/${size.id}`, {
        method: 'DELETE',
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success) {
        setSizeError(getReadableApiError(json.error, 'Unable to delete size.'))
        return
      }
      await fetchProduct()
    } catch {
      setSizeError('Unable to reach the server. Please try again.')
    } finally {
      setDeletingSizeId(null)
    }
  }

  async function handleSaveSize(size: ProductSize) {
    const trimmed = editingSizeName.trim()
    if (!trimmed) {
      setSizeError('Please enter a size name.')
      return
    }
    setSavingSize(true)
    setSizeError('')
    try {
      const res = await fetch(`/api/products/${productId}/sizes/${size.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        setSizeError(getReadableApiError(json.error, 'Unable to update size.'))
        return
      }
      setEditingSizeId(null)
      await fetchProduct()
    } catch {
      setSizeError('Unable to reach the server. Please try again.')
    } finally {
      setSavingSize(false)
    }
  }

  async function handleAddColor(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = newColorName.trim()
    if (!trimmed) {
      setColorError('Please enter a color name.')
      return
    }

    setAddingColor(true)
    setColorError('')
    try {
      const res = await fetch(`/api/products/${productId}/colors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          hex_code: newColorHex || null,
        }),
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setColorError(getReadableApiError(json.error, 'Unable to add color.'))
        return
      }

      setNewColorName('')
      await fetchProduct()
    } catch {
      setColorError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setAddingColor(false)
    }
  }

  async function handleDeleteColor(color: ProductColor) {
    if (!color.can_delete) return
    if (!window.confirm(`Hard delete color "${color.name}" and its unused variants?`)) return

    setDeletingColorId(color.id)
    setColorError('')
    try {
      const res = await fetch(`/api/products/${productId}/colors/${color.id}`, {
        method: 'DELETE',
      })
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }
      if (!res.ok || !json.success) {
        setColorError(getReadableApiError(json.error, 'Unable to delete color.'))
        return
      }
      await fetchProduct()
    } catch {
      setColorError('Unable to reach the server. Please try again.')
    } finally {
      setDeletingColorId(null)
    }
  }

  async function handleSaveColor(color: ProductColor) {
    const trimmed = editingColorName.trim()
    if (!trimmed) {
      setColorError('Please enter a color name.')
      return
    }
    setSavingColor(true)
    setColorError('')
    try {
      const res = await fetch(`/api/products/${productId}/colors/${color.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, hex_code: editingColorHex }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        setColorError(getReadableApiError(json.error, 'Unable to update color.'))
        return
      }
      setEditingColorId(null)
      await fetchProduct()
    } catch {
      setColorError('Unable to reach the server. Please try again.')
    } finally {
      setSavingColor(false)
    }
  }

  async function handleToggleVariantStatus(variant: ProductVariant) {
    setSavingVariantId(variant.id)
    setVariantError('')
    try {
      const res = await fetch(
        `/api/products/${productId}/variants/${variant.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active: !variant.is_active }),
        }
      )
      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setVariantError(
          getReadableApiError(json.error, 'Unable to update variant status.')
        )
        return
      }

      await fetchProduct()
    } catch {
      setVariantError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setSavingVariantId(null)
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-10 text-center text-sm text-[#6D0B1E]/70">
        Loading product details...
      </div>
    )
  }

  if (loadError || !product) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/products"
          className="inline-flex items-center gap-1 text-sm font-medium text-[#6D0B1E] hover:underline"
        >
          ← Back to Products
        </Link>
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
        >
          {loadError || 'Product not found.'}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/dashboard/products"
            className="text-xs font-semibold text-[#6D0B1E] hover:underline"
          >
            ← Back to Products
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#2A040C]">
              {product.name}
            </h1>
            {product.product_code && (
              <span className="rounded-lg bg-[#6D0B1E]/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#6D0B1E]">
                {product.product_code}
              </span>
            )}
          </div>
        </div>

        <span
          className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
            product.is_active
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-[#6D0B1E]/10 text-[#6D0B1E]'
          }`}
        >
          {product.is_active ? 'Active' : 'Inactive'}
        </span>
      </div>

      {/* Product Info + Photo Form */}
      <form
        onSubmit={handleSaveProduct}
        className="space-y-5 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs"
      >
        <h2 className="text-base font-semibold text-[#2A040C]">
          Product Details &amp; Photo
        </h2>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-28 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8]">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-xs font-bold tracking-[0.2em] text-[#6D0B1E]/40">
                VELIS
              </span>
            )}
          </div>

          <div className="space-y-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-4 py-2 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E]/10">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {uploadingImage ? 'Uploading...' : 'Change Photo'}
            </label>
            <p className="text-[11px] text-[#2A040C]/55">
              JPG, PNG, WebP, or AVIF up to 5 MB.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
              Product Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
              Product Code <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={50}
              value={productCode}
              onChange={(e) => setProductCode(e.target.value)}
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 font-mono text-sm outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
              Default Selling Price <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              required
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-[#2A040C]">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-[#6D0B1E]/30 accent-[#6D0B1E]"
          />
          Active product
        </label>

        {productError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {productError}
          </div>
        )}
        {productMessage && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            {productMessage}
          </div>
        )}

        <div>
          <button
            type="submit"
            disabled={savingProduct || uploadingImage}
            className="rounded-xl bg-[#6D0B1E] px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#530816] disabled:opacity-50"
          >
            {savingProduct ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Sizes & Colors */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[#2A040C]">Sizes</h2>

          <form onSubmit={handleAddSize} className="flex gap-2">
            <input
              type="text"
              required
              maxLength={50}
              value={newSizeName}
              onChange={(e) => setNewSizeName(e.target.value)}
              placeholder="Add size (e.g. XL)"
              className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
            <button
              type="submit"
              disabled={addingSize}
              className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#530816] disabled:opacity-50"
            >
              {addingSize ? 'Adding...' : 'Add'}
            </button>
          </form>

          {sizeError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {sizeError}
            </div>
          )}

          {product.sizes.length === 0 ? (
            <p className="text-sm text-[#2A040C]/55">No sizes added yet.</p>
          ) : (
            <ul className="divide-y divide-[#6D0B1E]/10">
              {[...product.sizes]
                .sort((a, b) => compareSizeNames(a.name, b.name))
                .map((size) => (
                  <li key={size.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      {editingSizeId === size.id ? (
                        <input
                          aria-label="Size name"
                          value={editingSizeName}
                          onChange={(event) => setEditingSizeName(event.target.value)}
                          maxLength={50}
                          className="w-28 rounded-lg border border-[#6D0B1E]/20 px-2 py-1"
                        />
                      ) : (
                        <span className="font-medium text-[#2A040C]">{size.name}</span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${size.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-[#6D0B1E]/10 text-[#6D0B1E]'}`}>
                        {size.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                    {editingSizeId === size.id ? (
                      <>
                        <button type="button" disabled={savingSize} onClick={() => void handleSaveSize(size)} className="rounded-lg bg-[#6D0B1E] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50">
                          {savingSize ? 'Saving...' : 'Save'}
                        </button>
                        <button type="button" disabled={savingSize} onClick={() => setEditingSizeId(null)} className="rounded-lg border border-[#6D0B1E]/20 px-2.5 py-1 text-xs font-medium text-[#6D0B1E] disabled:opacity-50">
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" disabled={editingSizeId !== null} onClick={() => { setEditingSizeId(size.id); setEditingSizeName(size.name); setSizeError('') }} className="rounded-lg border border-[#6D0B1E]/20 px-2.5 py-1 text-xs font-medium text-[#6D0B1E] disabled:opacity-50">
                        Edit
                      </button>
                    )}
                    {size.can_delete ? (
                      <button type="button" disabled={deletingSizeId !== null} onClick={() => handleDeleteSize(size)} title="Hard delete this size and its unused variants" className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                        {deletingSizeId === size.id ? 'Deleting...' : 'Hard Delete'}
                      </button>
                    ) : (
                      <span title="Variants of this size are present in a stock batch." className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                        Used in stock batch
                      </span>
                    )}
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-[#2A040C]">Colors</h2>

          <form onSubmit={handleAddColor} className="flex gap-2">
            <input
              type="text"
              required
              maxLength={50}
              value={newColorName}
              onChange={(e) => setNewColorName(e.target.value)}
              placeholder="Add color (e.g. Burgundy)"
              className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
            />
            <input
              type="color"
              value={newColorHex}
              onChange={(e) => setNewColorHex(e.target.value)}
              className="h-9 w-11 cursor-pointer rounded-xl border border-[#6D0B1E]/20 p-0.5"
              title="Pick color hex"
            />
            <button
              type="submit"
              disabled={addingColor}
              className="rounded-xl bg-[#6D0B1E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#530816] disabled:opacity-50"
            >
              {addingColor ? 'Adding...' : 'Add'}
            </button>
          </form>

          {colorError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {colorError}
            </div>
          )}

          {product.colors.length === 0 ? (
            <p className="text-sm text-[#2A040C]/55">No colors added yet.</p>
          ) : (
            <ul className="divide-y divide-[#6D0B1E]/10">
              {product.colors.map((color) => (
                <li key={color.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <div className="flex items-center gap-2.5">
                    {editingColorId === color.id ? (
                      <>
                        <input type="color" aria-label="Color value" value={editingColorHex} onChange={(event) => setEditingColorHex(event.target.value)} className="h-8 w-9 cursor-pointer rounded border p-0.5" />
                        <input aria-label="Color name" value={editingColorName} onChange={(event) => setEditingColorName(event.target.value)} maxLength={50} className="w-28 rounded-lg border border-[#6D0B1E]/20 px-2 py-1" />
                        <span className="font-mono text-xs text-[#2A040C]/45">{editingColorHex}</span>
                      </>
                    ) : (
                      <>
                        <span className="h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: color.hex_code ?? '#e2e8f0' }} />
                        <span className="font-medium text-[#2A040C]">{color.name}</span>
                        {color.hex_code && <span className="font-mono text-xs text-[#2A040C]/45">{color.hex_code}</span>}
                      </>
                    )}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${color.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-[#6D0B1E]/10 text-[#6D0B1E]'}`}>
                      {color.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                  {editingColorId === color.id ? (
                    <>
                      <button type="button" disabled={savingColor} onClick={() => void handleSaveColor(color)} className="rounded-lg bg-[#6D0B1E] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50">
                        {savingColor ? 'Saving...' : 'Save'}
                      </button>
                      <button type="button" disabled={savingColor} onClick={() => setEditingColorId(null)} className="rounded-lg border border-[#6D0B1E]/20 px-2.5 py-1 text-xs font-medium text-[#6D0B1E] disabled:opacity-50">
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button type="button" disabled={editingColorId !== null} onClick={() => { setEditingColorId(color.id); setEditingColorName(color.name); setEditingColorHex(color.hex_code ?? '#6D0B1E'); setColorError('') }} className="rounded-lg border border-[#6D0B1E]/20 px-2.5 py-1 text-xs font-medium text-[#6D0B1E] disabled:opacity-50">
                      Edit
                    </button>
                  )}
                  {color.can_delete ? (
                    <button type="button" disabled={deletingColorId !== null} onClick={() => handleDeleteColor(color)} title="Hard delete this color and its unused variants" className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                      {deletingColorId === color.id ? 'Deleting...' : 'Hard Delete'}
                    </button>
                  ) : (
                    <span title="Variants of this color are present in a stock batch." className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                      Used in stock batch
                    </span>
                  )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Grouped Variants Container */}
      <section className="space-y-4 rounded-2xl border border-[#6D0B1E]/12 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#2A040C]">
              Variants ({product.variants.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#2A040C]/60">
              SKUs are automatically generated as{' '}
              <code className="font-mono text-[#6D0B1E]">
                product_code-size-color
              </code>
              . Click a group to view its variants.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 self-start rounded-xl border border-[#6D0B1E]/15 bg-[#FAF7F8] p-1">
            <span className="px-2 text-[11px] font-semibold uppercase text-[#6D0B1E]/70">
              Group by
            </span>
            <button
              type="button"
              onClick={() => {
                setGroupBy('size')
                setExpandedGroups({})
              }}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                groupBy === 'size'
                  ? 'bg-[#6D0B1E] text-white'
                  : 'text-[#6D0B1E] hover:bg-white'
              }`}
            >
              Size
            </button>
            <button
              type="button"
              onClick={() => {
                setGroupBy('color')
                setExpandedGroups({})
              }}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                groupBy === 'color'
                  ? 'bg-[#6D0B1E] text-white'
                  : 'text-[#6D0B1E] hover:bg-white'
              }`}
            >
              Color
            </button>
          </div>
        </div>

        {variantError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {variantError}
          </div>
        )}

        {groupedVariants.length === 0 ? (
          <p className="text-sm text-[#2A040C]/55">
            Add at least one size and one color above to automatically generate
            variants.
          </p>
        ) : (
          <div className="space-y-3">
            {groupedVariants.map((group) => {
              const isOpen = !!expandedGroups[group.key]

              return (
                <div
                  key={group.key}
                  className="overflow-hidden rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGroups((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                    className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-white/70"
                  >
                    <div className="flex items-center gap-2.5">
                      {groupBy === 'color' && (
                        <span
                          className="h-4 w-4 rounded-full border border-black/15"
                          style={{
                            backgroundColor: group.hexCode ?? '#e2e8f0',
                          }}
                        />
                      )}
                      <span className="text-sm font-bold text-[#2A040C]">
                        {groupBy === 'size' ? `Size: ${group.label}` : group.label}
                      </span>
                      <span className="rounded-full bg-[#6D0B1E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6D0B1E]">
                        {group.variants.length}{' '}
                        {group.variants.length === 1 ? 'variant' : 'variants'}
                      </span>
                    </div>

                    <span className="text-xs font-semibold text-[#6D0B1E]">
                      {isOpen ? 'Hide ▲' : 'Show ▼'}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[#6D0B1E]/10 bg-white p-3 sm:p-4">
                      <div className="space-y-2">
                        {group.variants.map((variant) => (
                          <div
                            key={variant.id}
                            className="flex flex-col gap-3 rounded-xl border border-[#6D0B1E]/10 bg-[#FAF7F8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex flex-wrap items-center gap-3">
                              {groupBy === 'size' ? (
                                <div className="flex items-center gap-2 text-sm font-semibold text-[#2A040C]">
                                  <span
                                    className="h-3.5 w-3.5 rounded-full border border-black/15"
                                    style={{
                                      backgroundColor:
                                        variant.color?.hex_code ?? '#e2e8f0',
                                    }}
                                  />
                                  <span>{variant.color?.name ?? '—'}</span>
                                </div>
                              ) : (
                                <span className="text-sm font-semibold text-[#2A040C]">
                                  Size: {variant.size?.name ?? '—'}
                                </span>
                              )}

                              <span className="rounded-lg border border-[#6D0B1E]/15 bg-white px-2.5 py-1 font-mono text-xs font-medium text-[#6D0B1E]">
                                {variant.sku}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-3 sm:justify-end">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                  variant.is_active
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-[#6D0B1E]/10 text-[#6D0B1E]'
                                }`}
                              >
                                {variant.is_active ? 'Active' : 'Inactive'}
                              </span>

                              <button
                                type="button"
                                disabled={savingVariantId === variant.id}
                                onClick={() =>
                                  handleToggleVariantStatus(variant)
                                }
                                className="rounded-xl border border-[#6D0B1E]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#2A040C] hover:bg-[#FAF7F8] disabled:opacity-50"
                              >
                                {variant.is_active ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
