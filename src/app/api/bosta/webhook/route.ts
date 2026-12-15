import type { NextRequest } from 'next/server'
import {
  apiSuccess,
  apiValidationError,
  handleApiError,
  parseJsonBody,
} from '@/lib/api/response'
import { bostaWebhookPayloadSchema } from '@/lib/validations/bosta.schema'
import {
  handleBostaWebhook,
  verifyBostaWebhookAuth,
} from '@/services/bosta/webhook.service'

export async function POST(request: NextRequest) {
  try {
    verifyBostaWebhookAuth(request.headers)

    const body = await parseJsonBody(request)
    const parsed = bostaWebhookPayloadSchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error)
    }

    const result = await handleBostaWebhook(parsed.data)
    return apiSuccess(result, 200)
  } catch (error) {
    return handleApiError(error)
  }
}
