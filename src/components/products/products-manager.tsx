'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  getReadableApiError,
  type ApiErrorPayload,
} from '@/lib/api/client-error'
import { compareSizeNames } from '@/lib/products/size-order'

type Product = {
  id: string
  name: string
  product_code: string | null
  description: string | null
  default_selling_price: number
  image_url: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

type PaginationMeta = {
  page: number
  limit: number
  total: number
  totalPages: number
}

type DraftColor = {
  name: string
  hex_code: string
}

function ProductStatusDropdown({
  value,
  onChange,
}: {
  value: 'all' | 'true' | 'false'
  onChange: (value: 'all' | 'true' | 'false') => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const options = [
    { value: 'all', label: 'All statuses' },
    { value: 'true', label: 'Active only' },
    { value: 'false', label: 'Inactive only' },
  ] as const
  const selectedLabel = options.find((option) => option.value === value)?.label ?? 'All statuses'

  useEffect(() => {
    if (!open) return
    function closeOnOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [open])

  return (
    <div ref={rootRef} className="relative w-full sm:w-56">
      <button
        type="button"
        aria-label="Filter products by status"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}
        className={['flex h-12 w-full items-center justify-between gap-3 rounded-2xl border px-4 text-left text-sm font-normal outline-none transition focus-visible:ring-2 focus-visible:ring-[#6D0B1E]/20', open
          ? 'border-[#6D0B1E] bg-white text-[#480512] shadow-[0_0_0_3px_rgba(109,11,30,0.08)]'
          : 'border-[#6D0B1E]/15 bg-[#FAF7F8] text-[#2A040C] hover:border-[#6D0B1E]/35 hover:bg-white'].join(' ')}
      >
        <span className="min-w-0 truncate">{selectedLabel}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={['h-4 w-4 shrink-0 text-[#6D0B1E] transition-transform', open ? 'rotate-180' : ''].join(' ')}>
          <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl border border-[#6D0B1E]/15 bg-white p-1.5 shadow-[0_16px_40px_rgba(42,4,12,0.18)]">
          <div role="listbox" aria-label="Product status" className="space-y-1">
            {options.map((option) => {
              const active = option.value === value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(option.value); setOpen(false) }}
                  className={['flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition', active
                    ? 'bg-[#6D0B1E] font-semibold text-white'
                    : 'text-[#3D0612] hover:bg-[#F6EEF0] focus-visible:bg-[#F6EEF0] focus-visible:outline-none'].join(' ')}
                >
                  <span>{option.label}</span>
                  {active && <span aria-hidden="true">✓</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default function ProductsManager() {
  const [products, setProducts] = useState<Product[]>([])
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 18,
    total: 0,
    totalPages: 0,
  })
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [togglingId, setTogglingId] = useState<string | null>(null)

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [productCode, setProductCode] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [sizeInput, setSizeInput] = useState('')
  const [sizes, setSizes] = useState<string[]>([])
  const [colorNameInput, setColorNameInput] = useState('')
  const [colorHexInput, setColorHexInput] = useState('#6D0B1E')
  const [colors, setColors] = useState<DraftColor[]>([])
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const fetchProducts = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '18',
      })
      if (search.trim()) {
        params.set('search', search.trim())
      }
      if (statusFilter !== 'all') {
        params.set('is_active', statusFilter)
      }

      const res = await fetch(`/api/products?${params.toString()}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success: boolean
        data?: Product[]
        meta?: PaginationMeta
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setError(
          getReadableApiError(json.error, 'Unable to load the products list.')
        )
        return
      }

      setProducts(json.data ?? [])
      if (json.meta) {
        setMeta(json.meta)
      }
    } catch {
      setError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setLoading(false)
    }
  }, [page, search, statusFilter])

  useEffect(() => {
    let cancelled = false

    async function load() {
      const params = new URLSearchParams({
        page: String(page),
        limit: '18',
      })
      if (search.trim()) {
        params.set('search', search.trim())
      }
      if (statusFilter !== 'all') {
        params.set('is_active', statusFilter)
      }

      try {
        const res = await fetch(`/api/products?${params.toString()}`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as {
          success: boolean
          data?: Product[]
          meta?: PaginationMeta
          error?: ApiErrorPayload
        }

        if (cancelled) return

        if (!res.ok || !json.success) {
          setError(
            getReadableApiError(json.error, 'Unable to load the products list.')
          )
          return
        }

        setError('')
        setProducts(json.data ?? [])
        if (json.meta) {
          setMeta(json.meta)
        }
      } catch {
        if (!cancelled) {
          setError(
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
  }, [page, search, statusFilter])

  function resetCreateModal() {
    setName('')
    setProductCode('')
    setDescription('')
    setPrice('')
    setIsActive(true)
    setImageUrl(null)
    setImagePreview(null)
    setSizeInput('')
    setSizes([])
    setColorNameInput('')
    setColorHexInput('#6D0B1E')
    setColors([])
    setCreateError('')
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setCreateError('')
    setUploadingImage(true)

    const localPreview = URL.createObjectURL(file)
    setImagePreview(localPreview)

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
        setCreateError(
          getReadableApiError(json.error, 'Unable to upload product photo.')
        )
        setImagePreview(null)
        setImageUrl(null)
        return
      }

      setImageUrl(json.data.url)
    } catch {
      setCreateError(
        'Unable to upload photo. Please check your connection and try again.'
      )
      setImagePreview(null)
      setImageUrl(null)
    } finally {
      setUploadingImage(false)
    }
  }

  function handleAddDraftSize() {
    const trimmed = sizeInput.trim()
    if (!trimmed) return
    if (sizes.includes(trimmed)) {
      setCreateError(`Size "${trimmed}" is already in the list.`)
      return
    }
    setCreateError('')
    setSizes((prev) => [...prev, trimmed])
    setSizeInput('')
  }

  function handleAddDraftColor() {
    const trimmed = colorNameInput.trim()
    if (!trimmed) return
    if (colors.some((c) => c.name === trimmed)) {
      setCreateError(`Color "${trimmed}" is already in the list.`)
      return
    }
    setCreateError('')
    setColors((prev) => [
      ...prev,
      { name: trimmed, hex_code: colorHexInput || '#6D0B1E' },
    ])
    setColorNameInput('')
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault()
    setCreateError('')

    if (uploadingImage) {
      setCreateError('Please wait for the photo upload to finish.')
      return
    }

    if (!name.trim()) {
      setCreateError('Product name is required.')
      return
    }

    if (!productCode.trim()) {
      setCreateError('Product code is required.')
      return
    }

    const numericPrice = Number(price)
    if (price === '' || Number.isNaN(numericPrice) || numericPrice < 0) {
      setCreateError('Please enter a valid selling price (0 or greater).')
      return
    }

    setCreating(true)
    try {
      const payload = {
        name: name.trim(),
        product_code: productCode.trim(),
        description: description.trim() ? description.trim() : null,
        default_selling_price: numericPrice,
        image_url: imageUrl,
        is_active: isActive,
        sizes: sizes.map((s) => ({ name: s })),
        colors: colors.map((c) => ({ name: c.name, hex_code: c.hex_code })),
      }

      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const json = (await res.json()) as {
        success: boolean
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success) {
        setCreateError(
          getReadableApiError(json.error, 'Unable to create product.')
        )
        return
      }

      resetCreateModal()
      setIsCreateOpen(false)
      setPage(1)
      await fetchProducts()
    } catch {
      setCreateError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setCreating(false)
    }
  }

  async function handleToggleStatus(product: Product) {
    setTogglingId(product.id)
    setError('')
    try {
      const res = await fetch(`/api/products/${product.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !product.is_active }),
      })
      const json = (await res.json()) as {
        success: boolean
        data?: Product
        error?: ApiErrorPayload
      }

      if (!res.ok || !json.success || !json.data) {
        setError(
          getReadableApiError(json.error, 'Unable to update product status.')
        )
        return
      }

      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? json.data! : p))
      )
    } catch {
      setError(
        'Unable to reach the server. Please check your connection and try again.'
      )
    } finally {
      setTogglingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2A040C]">
            Products
          </h1>
          <p className="mt-1 text-sm text-[#6D0B1E]/70">
            Browse your catalog, upload product photos, and manage variants.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetCreateModal()
            setIsCreateOpen(true)
          }}
          className="rounded-xl bg-[#6D0B1E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#6D0B1E]/20 transition hover:bg-[#530816]"
        >
          Create
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#6D0B1E]/10 bg-white p-4 shadow-xs">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search products by name..."
          className="h-12 min-w-[220px] flex-1 rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8] px-4 text-sm text-[#2A040C] placeholder:text-[#6D0B1E]/40 outline-none transition focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
        />

        <ProductStatusDropdown
          value={statusFilter}
          onChange={(value) => {
            setStatusFilter(value)
            setPage(1)
          }}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Product Cards Grid */}
      {loading ? (
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-12 text-center text-sm text-[#6D0B1E]/70">
          Loading products...
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-[#6D0B1E]/10 bg-white p-12 text-center">
          <p className="text-sm font-medium text-[#2A040C]">No products found</p>
          <p className="mt-1 text-xs text-[#6D0B1E]/65">
            Click &ldquo;Create&rdquo; to add your first product to the catalog.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {products.map((product) => (
            <article
              key={product.id}
              className="group flex overflow-hidden rounded-2xl border border-[#6D0B1E]/12 bg-white shadow-xs transition hover:border-[#6D0B1E]/25 hover:shadow-md"
            >
              {/* Product Photo */}
              <Link
                href={`/dashboard/products/${product.id}`}
                className="relative h-32 w-28 shrink-0 overflow-hidden bg-gradient-to-br from-[#F6EEF0] via-[#EFE2E5] to-[#E5CFD5] sm:h-36 sm:w-36"
              >
                {product.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={product.image_url}
                    alt={product.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center text-[#6D0B1E]/40">
                    <span className="text-xl font-bold tracking-[0.28em]">
                      VELIS
                    </span>
                    <span className="mt-1 text-[11px] uppercase tracking-wider">
                      No photo
                    </span>
                  </div>
                )}

                <span
                  className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
                    product.is_active
                      ? 'bg-emerald-600/90 text-white'
                      : 'bg-[#2A040C]/75 text-white'
                  }`}
                >
                  {product.is_active ? 'Active' : 'Inactive'}
                </span>
              </Link>

              {/* Card Details */}
              <div className="flex min-w-0 flex-1 flex-col justify-between p-3 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/dashboard/products/${product.id}`}
                      className="text-base font-semibold text-[#2A040C] hover:text-[#6D0B1E] hover:underline"
                    >
                      {product.name}
                    </Link>
                    <span className="shrink-0 text-sm font-bold text-[#6D0B1E]">
                      {Number(product.default_selling_price).toFixed(2)}
                    </span>
                  </div>

                  {product.product_code && (
                    <span className="mt-1 inline-block rounded-md bg-[#6D0B1E]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#6D0B1E]">
                      {product.product_code}
                    </span>
                  )}

                  <p className="mt-1.5 line-clamp-2 text-xs text-[#2A040C]/65">
                    {product.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-2 sm:mt-0 sm:min-w-56 sm:border-l sm:border-[#6D0B1E]/10 sm:pl-5">
                  <Link
                    href={`/dashboard/products/${product.id}`}
                    className="flex-1 rounded-xl bg-[#6D0B1E]/10 px-3 py-2 text-center text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E] hover:text-white"
                  >
                    Manage Details
                  </Link>
                  <button
                    type="button"
                    disabled={togglingId === product.id}
                    onClick={() => handleToggleStatus(product)}
                    className="rounded-xl border border-[#6D0B1E]/15 px-3 py-2 text-xs font-medium text-[#2A040C]/80 transition hover:bg-[#FAF7F8] disabled:opacity-50"
                  >
                    {product.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pagination */}
      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-[#6D0B1E]/10 bg-white px-5 py-3 text-xs text-[#6D0B1E]/80">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} products)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-[#6D0B1E]/15 px-3 py-1.5 font-medium hover:bg-[#FAF7F8] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-[#6D0B1E]/15 px-3 py-1.5 font-medium hover:bg-[#FAF7F8] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Create Product Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A040C]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-product-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#6D0B1E]/20 bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[#540817] to-[#6D0B1E] px-6 py-4 text-white">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-rose-200/80">
                  VELIS Catalog
                </p>
                <h2
                  id="create-product-title"
                  className="text-lg font-bold tracking-tight"
                >
                  Create New Product
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-sm text-white transition hover:bg-white/20"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-5 p-6">
              {/* Photo Upload */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                  Product Photo
                </label>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="flex h-28 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#6D0B1E]/15 bg-[#FAF7F8]">
                    {imagePreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imagePreview}
                        alt="Product preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-medium text-[#6D0B1E]/45">
                        No photo
                      </span>
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#6D0B1E]/25 bg-[#FAF7F8] px-4 py-2 text-xs font-semibold text-[#6D0B1E] transition hover:bg-[#6D0B1E]/10">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                      {uploadingImage ? 'Uploading photo...' : 'Upload Photo'}
                    </label>
                    <p className="text-[11px] text-[#2A040C]/55">
                      JPG, PNG, WebP, or AVIF up to 5 MB.
                    </p>
                  </div>
                </div>
              </div>

              {/* Name, Code & Price */}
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
                    placeholder="e.g. Velis Signature Tee"
                    className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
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
                    placeholder="e.g. VLS-TEE"
                    className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 font-mono text-sm text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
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
                    placeholder="0.00"
                    className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Fabric, fit, or styling notes..."
                  className="w-full rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3.5 py-2 text-sm text-[#2A040C] outline-none focus:border-[#6D0B1E] focus:bg-white focus:ring-2 focus:ring-[#6D0B1E]/15"
                />
              </div>

              {/* Sizes & Colors */}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Initial Sizes
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={sizeInput}
                      onChange={(e) => setSizeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddDraftSize()
                        }
                      }}
                      placeholder="e.g. S, M, L"
                      className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftSize}
                      className="rounded-xl border border-[#6D0B1E]/20 px-3 py-2 text-xs font-semibold text-[#6D0B1E] hover:bg-[#6D0B1E]/10"
                    >
                      Add
                    </button>
                  </div>
                  {sizes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[...sizes].sort(compareSizeNames).map((s) => (
                        <span
                          key={s}
                          className="inline-flex items-center gap-1 rounded-full bg-[#6D0B1E]/10 px-2.5 py-1 text-xs font-medium text-[#6D0B1E]"
                        >
                          {s}
                          <button
                            type="button"
                            onClick={() =>
                              setSizes((prev) =>
                                prev.filter((item) => item !== s)
                              )
                            }
                            className="hover:text-red-700"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#480512]">
                    Initial Colors
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={colorNameInput}
                      onChange={(e) => setColorNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddDraftColor()
                        }
                      }}
                      placeholder="e.g. Burgundy"
                      className="flex-1 rounded-xl border border-[#6D0B1E]/20 bg-[#FAF7F8] px-3 py-2 text-sm outline-none focus:border-[#6D0B1E] focus:bg-white"
                    />
                    <input
                      type="color"
                      value={colorHexInput}
                      onChange={(e) => setColorHexInput(e.target.value)}
                      className="h-9 w-10 cursor-pointer rounded-xl border border-[#6D0B1E]/20 p-0.5"
                      title="Pick color"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftColor}
                      className="rounded-xl border border-[#6D0B1E]/20 px-3 py-2 text-xs font-semibold text-[#6D0B1E] hover:bg-[#6D0B1E]/10"
                    >
                      Add
                    </button>
                  </div>
                  {colors.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {colors.map((c) => (
                        <span
                          key={c.name}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#6D0B1E]/10 px-2.5 py-1 text-xs font-medium text-[#6D0B1E]"
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: c.hex_code }}
                          />
                          {c.name}
                          <button
                            type="button"
                            onClick={() =>
                              setColors((prev) =>
                                prev.filter((item) => item.name !== c.name)
                              )
                            }
                            className="hover:text-red-700"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-[#2A040C]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#6D0B1E]/30 accent-[#6D0B1E]"
                />
                Active product
              </label>

              {createError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-[#6D0B1E]/10 pt-4">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-xl border border-[#6D0B1E]/20 px-4 py-2 text-sm font-medium text-[#2A040C] hover:bg-[#FAF7F8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || uploadingImage}
                  className="rounded-xl bg-[#6D0B1E] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#530816] disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
