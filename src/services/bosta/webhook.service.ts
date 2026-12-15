import { timingSafeEqual } from 'node:crypto'
import { AppError } from '@/lib/api/response'
import { getBostaStateInfo } from '@/lib/bosta/states'
import type { BostaWebhookPayload } from '@/lib/bosta/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { hydrateAndSyncBostaDelivery } from '@/services/bosta/order-sync.service'

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Verifies the incoming Bosta webhook header against BOSTA_WEBHOOK_SECRET.
 */
export function verifyBostaWebhookAuth(headers: Headers): void {
  const expectedSecret = process.env.BOSTA_WEBHOOK_SECRET?.trim()

  if (!expectedSecret) {
    if (process.env.NODE_ENV === 'production') {
      throw new AppError(
        'BOSTA_WEBHOOK_CONFIG_ERROR',
        'BOSTA_WEBHOOK_SECRET is not configured.',
        500
      )
    }
    return
  }

  const authHeader = headers.get('authorization')?.trim()
  const customHeader = headers.get('x-bosta-webhook-secret')?.trim()
  const candidate = authHeader || customHeader

  if (!candidate || !safeCompare(candidate, expectedSecret)) {
    throw new AppError(
      'UNAUTHORIZED',
      'Invalid webhook authorization header.',
      401
    )
  }
}

/**
 * Logs the raw webhook payload to bosta_webhook_logs, then hydrates the full
 * Bosta delivery and applies state-driven order/inventory/ledger rules.
 */
export async function handleBostaWebhook(payload: BostaWebhookPayload) {
  const stateInfo = getBostaStateInfo(payload.state)
  const supabase = createAdminClient()

  const { data: logRow } = await supabase
    .from('bosta_webhook_logs')
    .insert({
      bosta_order_id: payload._id,
      tracking_number: payload.trackingNumber,
      state_code: payload.state,
      type: payload.type,
      payload,
      processed: false,
    })
    .select('id')
    .single()

  try {
    const syncResult = await hydrateAndSyncBostaDelivery(
      payload.trackingNumber,
      supabase
    )

    if (logRow?.id) {
      await supabase
        .from('bosta_webhook_logs')
        .update({ processed: true })
        .eq('id', logRow.id)
    }

    return {
      received: true,
      ...syncResult,
      stateName: stateInfo?.name ?? 'Unknown',
    }
  } catch (err) {
    if (logRow?.id) {
      await supabase
        .from('bosta_webhook_logs')
        .update({
          processed: false,
          error_message: err instanceof Error ? err.message : 'Unknown error',
        })
        .eq('id', logRow.id)
    }
    throw err
  }
}
