import { NextRequest } from 'next/server'
import {
  AppError,
  apiSuccess,
  handleApiError,
  requireApiAuth,
} from '@/lib/api/response'
import { createClient } from '@/lib/supabase/server'

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
])

export async function POST(request: NextRequest) {
  try {
    await requireApiAuth()

    const formData = await request.formData()
    const file = formData.get('file')

    if (!(file instanceof File)) {
      throw new AppError(
        'MISSING_FILE',
        'Please select an image file to upload.',
        400
      )
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      throw new AppError(
        'INVALID_FILE_TYPE',
        'Only JPG, PNG, WebP, and AVIF images are supported.',
        400
      )
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new AppError(
        'FILE_TOO_LARGE',
        'Image size must be 5 MB or less.',
        400
      )
    }

    const extension = file.name.split('.').pop()?.toLowerCase() || 'png'
    const filePath = `products/${crypto.randomUUID()}.${extension}`

    const supabase = await createClient()
    const arrayBuffer = await file.arrayBuffer()

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(filePath, arrayBuffer, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      throw new AppError(
        'UPLOAD_FAILED',
        `Unable to upload image: ${uploadError.message}`,
        500
      )
    }

    const { data: publicUrlData } = supabase.storage
      .from('product-images')
      .getPublicUrl(filePath)

    return apiSuccess({ url: publicUrlData.publicUrl, path: filePath }, 201)
  } catch (error) {
    return handleApiError(error)
  }
}
