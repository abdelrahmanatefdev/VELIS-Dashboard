export type ApiErrorPayload = {
  code?: string
  message?: string
  details?: Array<{ path?: string; message?: string }>
}

const ERROR_MESSAGES: Record<string, string> = {
  UNAUTHORIZED: 'Your session has expired. Please sign in again.',
  PRODUCT_NOT_FOUND: 'Product not found. It may have been removed.',
  SIZE_NOT_FOUND: 'Size not found for this product.',
  COLOR_NOT_FOUND: 'Color not found for this product.',
  VARIANT_NOT_FOUND: 'Product variant not found.',
  BATCH_NOT_FOUND: 'Stock batch not found.',
  EXPENSE_NOT_FOUND: 'Batch expense not found.',
  LAYER_NOT_FOUND: 'Stock layer not found.',
  DUPLICATE_SIZE: 'This product already has a size with that name.',
  DUPLICATE_COLOR: 'This product already has a color with that name.',
  PRODUCT_ATTRIBUTE_IN_USE:
    'This size or color has variants in a stock batch and cannot be deleted.',
  DUPLICATE_PRODUCT_CODE: 'A product with this product code already exists.',
  DUPLICATE_SKU:
    'That SKU is already used by another variant. Please enter a unique SKU.',
  DUPLICATE_BATCH_NUMBER:
    'A stock batch with this batch number already exists for this product.',
  CONFLICT: 'A record with these details already exists.',
  BUSINESS_RULE_VIOLATION: 'This operation violates a business rule.',
  INSUFFICIENT_STOCK: 'Not enough available stock for this operation.',
  VALIDATION_ERROR: 'Please check your input and try again.',
  INVALID_JSON: 'The request could not be processed. Please try again.',
  MISSING_FILE: 'Please select an image file to upload.',
  INVALID_FILE_TYPE: 'Only JPG, PNG, WebP, and AVIF images are supported.',
  FILE_TOO_LARGE: 'Image size must be 5 MB or less.',
  UPLOAD_FAILED: 'Unable to upload image. Please try again.',
  DATABASE_ERROR: 'A database error occurred while saving your changes.',
  INTERNAL_ERROR: 'An unexpected server error occurred. Please try again.',
}

export function getReadableApiError(
  errorPayload?: ApiErrorPayload | null,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (!errorPayload) return fallback

  if (
    errorPayload.code === 'VALIDATION_ERROR' &&
    Array.isArray(errorPayload.details) &&
    errorPayload.details.length > 0
  ) {
    const messages = errorPayload.details
      .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
      .filter(Boolean)

    if (messages.length > 0) {
      return `Please fix the following: ${messages.join(' • ')}`
    }
  }

  if (errorPayload.code === 'BUSINESS_RULE_VIOLATION' && errorPayload.message) {
    return errorPayload.message
  }

  if (errorPayload.code && ERROR_MESSAGES[errorPayload.code]) {
    return ERROR_MESSAGES[errorPayload.code]
  }

  return errorPayload.message || fallback
}
