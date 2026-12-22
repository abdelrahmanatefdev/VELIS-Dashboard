import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { deliveryService } from '@/services/bosta/delivery.service'
import type { BostaListDeliveriesParams } from '@/lib/bosta/types'

type AnyRecord = Record<string, unknown>
type ShipmentLedgerEntry = {
  order_id: string
  bosta_shipment_id: string
  source: 'bosta_cod' | 'bosta_flexship' | 'bosta_fee'
  direction: 'inflow' | 'outflow'
  amount: number
  reference_number: string
  status: 'pending' | 'settled'
  notes: string
}

async function saveShipmentLedgerEntry(
  supabase: SupabaseClient,
  entry: ShipmentLedgerEntry
) {
  const { data: existing, error: lookupError } = await supabase
    .from('order_transactions')
    .select('id')
    .eq('bosta_shipment_id', entry.bosta_shipment_id)
    .eq('source', entry.source)
    .eq('direction', entry.direction)
    .limit(1)
    .maybeSingle()

  if (lookupError) {
    throw new Error(`Failed to look up Bosta ledger entry: ${lookupError.message}`)
  }

  const { error } = existing
    ? await supabase
        .from('order_transactions')
        .update(entry)
        .eq('id', existing.id)
    : await supabase.from('order_transactions').insert(entry)

  if (error) {
    throw new Error(`Failed to save Bosta ledger entry: ${error.message}`)
  }
}

function asRecord(val: unknown): AnyRecord | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as AnyRecord)
    : null
}

function asString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null
}

function asNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val)
    if (Number.isFinite(n)) return n
  }
  return fallback
}

function asBoolean(val: unknown, fallback = false): boolean {
  return typeof val === 'boolean' ? val : fallback
}

function normalizeDeliveryType(value: unknown): string | null {
  const typeObject = asRecord(value)
  const rawType = asString(typeObject?.value) ?? asString(value)
  if (!rawType) return null

  const key = rawType.toLowerCase().replace(/[^a-z0-9]/g, '')
  const knownTypes: Record<string, string> = {
    send: 'SEND',
    exchange: 'EXCHANGE',
    customerreturnpickup: 'CUSTOMER_RETURN_PICKUP',
    returntoorigin: 'RTO',
    signandreturn: 'SIGN_AND_RETURN',
    fxfsend: 'FXF_SEND',
  }

  return knownTypes[key] ?? rawType.trim().toUpperCase().replace(/[\s-]+/g, '_')
}

function extractOrderNumber(
  businessReference: string | null,
  trackingNumber: string
): string {
  if (businessReference) {
    const match = businessReference.match(/#\d+/)
    if (match) return match[0]
    return businessReference
  }
  return `BOSTA-${trackingNumber}`
}

function unwrapDeliveryPayload(raw: unknown): AnyRecord {
  const root = asRecord(raw) ?? {}
  const inner = asRecord(root.data)
  if (inner && (inner._id || inner.trackingNumber)) {
    return inner
  }
  return root
}

/**
 * Hydrates a Bosta delivery via GET /deliveries/business/{trackingNumber},
 * links/creates the commercial order in `shopify_orders` + `order_items`,
 * upserts `bosta_shipments`, and applies state-driven FIFO & ledger rules.
 */
export async function hydrateAndSyncBostaDelivery(
  trackingNumber: string,
  supabaseClient?: SupabaseClient,
  searchDelivery?: AnyRecord | null
) {
  const supabase = supabaseClient ?? createAdminClient()

  const apiResponse = await deliveryService.getById(trackingNumber)
  const d = unwrapDeliveryPayload(apiResponse)

  const bostaOrderId = asString(d._id) ?? trackingNumber
  const resolvedTracking = asString(d.trackingNumber) ?? trackingNumber
  const shopifyOrderId = asString(d.shopifyOrderId)
  const businessReference = asString(d.businessReference)
  const creationSrc = asString(d.creationSrc)
  const orderNumber = extractOrderNumber(businessReference, resolvedTracking)

  // Bosta's search response uses an object like { code, value: "Send" }.
  // Prefer its value when available, then fall back to the hydrated response.
  const type =
    normalizeDeliveryType(searchDelivery?.type) ??
    normalizeDeliveryType(d.type) ??
    'SEND'
  const oldType = normalizeDeliveryType(d.oldType)

  const stateObj = asRecord(d.state)
  const stateCode = stateObj ? asNumber(stateObj.code, 0) : asNumber(d.state, 0)
  const stateValue = stateObj ? asString(stateObj.value) : null
  const maskedState = asString(d.maskedState)
  const isConfirmedDelivery = asBoolean(d.isConfirmedDelivery, false)

  const receiver = asRecord(d.receiver)
  const receiverName =
    asString(receiver?.fullName) ||
    [asString(receiver?.firstName), asString(receiver?.lastName)]
      .filter(Boolean)
      .join(' ') ||
    null
  const receiverPhone = asString(receiver?.phone)
  const receiverSecondPhone = asString(receiver?.secondPhone)
  const receiverRanking =
    receiver?.ranking !== undefined ? asNumber(receiver.ranking, 0) : null

  const dropOff = asRecord(d.dropOffAddress)
  const cityObj = asRecord(dropOff?.city)
  const zoneObj = asRecord(dropOff?.zone)
  const districtObj = asRecord(dropOff?.district)
  const dropoffCity = asString(cityObj?.name) ?? asString(dropOff?.city)
  const dropoffZone = asString(zoneObj?.name) ?? asString(dropOff?.zone)
  const dropoffDistrict =
    asString(districtObj?.name) ?? asString(dropOff?.district)
  const dropoffFirstLine = asString(dropOff?.firstLine)
  const dropoffSecondLine = asString(dropOff?.secondLine)
  const dropoffGeo = dropOff?.geoLocation ?? null

  const currentCod = asNumber(d.cod, 0)
  const originalCod =
    d.originalCod !== undefined
      ? asNumber(d.originalCod, currentCod)
      : currentCod
  const collectedCod = asNumber(d.collectedCod, 0)

  const flex = asRecord(d.flexShippingInfo)
  const searchFlex = asRecord(searchDelivery?.flexShippingInfo)
  const flexIsEligible = asBoolean(
    flex?.isOrderEligible ?? flex?.isEligible ??
      searchFlex?.isOrderEligible ?? searchFlex?.isEligible,
    false
  )
  const flexAmountToCollect = asNumber(
    flex?.amountToBeCollected ?? flex?.amountToCollect ??
      searchFlex?.amountToBeCollected ?? searchFlex?.amountToCollect,
    0
  )
  const flexIsCollected = asBoolean(
    flex?.isAmountCollected ?? searchFlex?.isAmountCollected,
    false
  )
  const flexCustomerRejected = asBoolean(
    flex?.isCustomerRejectedToPay ?? flex?.customerRejected ??
      searchFlex?.isCustomerRejectedToPay ?? searchFlex?.customerRejected,
    false
  )
  const flexStatus =
    asString(flex?.status) ?? asString(searchFlex?.status)

  const pricing = asRecord(d.pricing)
  const estimatedFeeAfterVat = asNumber(pricing?.priceAfterVat, 0)

  const wallet = asRecord(d.wallet)
  const cashCycle = asRecord(wallet?.cashCycle)
  const isWalletSettled = cashCycle !== null
  const actualBostaFees = cashCycle ? asNumber(cashCycle.bosta_fees, 0) : 0
  const depositedAmount = cashCycle ? asNumber(cashCycle.deposited_amt, 0) : 0
  const depositedAt = asString(cashCycle?.deposited_at)
  const cashoutTxId = asString(cashCycle?.cashout_tx_id)
  const cashCycleId = asString(cashCycle?._id)
  const feeBreakdown = cashCycle
    ? {
        shipping: cashCycle.shipping ?? null,
        expedite: cashCycle.expedite ?? null,
        open_package: cashCycle.open_package ?? null,
        vat: cashCycle.vat ?? null,
      }
    : null

  // 1. Match or create shopify_orders record
  let orderId: string | null = null

  if (shopifyOrderId) {
    const { data: byShopifyId } = await supabase
      .from('shopify_orders')
      .select('id')
      .eq('shopify_order_id', shopifyOrderId)
      .maybeSingle()
    if (byShopifyId) orderId = byShopifyId.id
  }

  if (!orderId) {
    const { data: byOrderNumber } = await supabase
      .from('shopify_orders')
      .select('id')
      .eq('order_number', orderNumber)
      .maybeSingle()
    if (byOrderNumber) orderId = byOrderNumber.id
  }

  if (!orderId) {
    const initialOrderTotal = originalCod > 0 ? originalCod : currentCod
    const { data: createdOrder, error: createOrderErr } = await supabase
      .from('shopify_orders')
      .insert({
        shopify_order_id: shopifyOrderId,
        order_number: orderNumber,
        customer_name: receiverName,
        customer_phone: receiverPhone,
        shipping_city: dropoffCity,
        shipping_address: [dropoffFirstLine, dropoffSecondLine]
          .filter(Boolean)
          .join(', ') || null,
        payment_gateway_type: initialOrderTotal > 0 ? 'cod_full' : 'instapay_full',
        order_subtotal: initialOrderTotal,
        total_order_price: initialOrderTotal,
        financial_status: stateCode === 45 ? 'paid' : 'unpaid',
        fulfillment_status: stateValue ?? String(stateCode),
        notes: asString(d.notes),
      })
      .select('id')
      .single()

    if (createOrderErr) {
      throw new Error(`Failed to create order: ${createOrderErr.message}`)
    }
    orderId = createdOrder.id

    // Create initial order_item from Bosta specs (auto-match SKU if present)
    const specs = asRecord(d.specs)
    const pkgDetails = asRecord(specs?.packageDetails)
    const itemCount = Math.max(1, asNumber(pkgDetails?.itemsCount, 1))
    const itemDesc = asString(pkgDetails?.description) ?? 'Bosta Order Item'

    const possibleSku = asString(pkgDetails?.sku) ?? asString(d.businessReference)
    // Bosta's itemsCount is a piece count. Store each piece as its own order
    // item so the manager can assign a different variant to every item.
    // Only auto-map a SKU when the delivery contains a single piece; applying
    // one package-level SKU to every row would prevent mixed-variant orders.
    let matchedVariantId: string | null = null
    if (itemCount === 1 && possibleSku) {
      const { data: variantMatch } = await supabase
        .from('product_variants')
        .select('id')
        .eq('sku', possibleSku)
        .maybeSingle()
      if (variantMatch) matchedVariantId = variantMatch.id
    }

    const unitSellingPrice = Number((initialOrderTotal / itemCount).toFixed(2))
    const orderItemRows = Array.from({ length: itemCount }, (_, index) => ({
      order_id: orderId,
      variant_id: matchedVariantId,
      sku_snapshot: itemCount === 1 ? possibleSku : null,
      item_name: itemCount === 1 ? itemDesc : `${itemDesc} (${index + 1})`,
      quantity: 1,
      unit_selling_price: unitSellingPrice,
    }))
    const { error: createItemsErr } = await supabase
      .from('order_items')
      .insert(orderItemRows)
    if (createItemsErr) {
      throw new Error(`Failed to create order items: ${createItemsErr.message}`)
    }
  } else {
    // Update fulfillment/financial status on existing order
    await supabase
      .from('shopify_orders')
      .update({
        fulfillment_status: stateValue ?? String(stateCode),
        ...(stateCode === 45 ? { financial_status: 'paid' } : {}),
      })
      .eq('id', orderId)
  }

  if (!orderId) {
    throw new Error(`Unable to resolve order for Bosta delivery ${resolvedTracking}`)
  }

  // 2. Preserve original_cod on RTO mutations & upsert bosta_shipments
  const { data: existingShipment } = await supabase
    .from('bosta_shipments')
    .select('id, original_cod, state_code')
    .eq('tracking_number', resolvedTracking)
    .maybeSingle()

  const preservedOriginalCod =
    existingShipment && existingShipment.original_cod > 0 && (type === 'RTO' || oldType === 'SEND')
      ? existingShipment.original_cod
      : originalCod

  const { data: upsertedShipment, error: shipmentErr } = await supabase
    .from('bosta_shipments')
    .upsert(
      {
        bosta_order_id: bostaOrderId,
        tracking_number: resolvedTracking,
        order_id: orderId,
        shopify_order_id: shopifyOrderId,
        business_reference: businessReference,
        creation_src: creationSrc,
        type,
        old_type: oldType,
        state_code: stateCode,
        state_value: stateValue,
        masked_state: maskedState,
        is_confirmed_delivery: isConfirmedDelivery,
        receiver_name: receiverName,
        receiver_phone: receiverPhone,
        receiver_second_phone: receiverSecondPhone,
        receiver_ranking: receiverRanking,
        dropoff_city: dropoffCity,
        dropoff_zone: dropoffZone,
        dropoff_district: dropoffDistrict,
        dropoff_first_line: dropoffFirstLine,
        dropoff_second_line: dropoffSecondLine,
        dropoff_geo: dropoffGeo,
        current_cod: currentCod,
        original_cod: preservedOriginalCod,
        collected_cod: collectedCod,
        flex_is_eligible: flexIsEligible,
        flex_amount_to_collect: flexAmountToCollect,
        flex_is_collected: flexIsCollected,
        flex_customer_rejected: flexCustomerRejected,
        flex_status: flexStatus,
        estimated_fee_after_vat: estimatedFeeAfterVat,
        actual_bosta_fees: actualBostaFees,
        fee_breakdown: feeBreakdown,
        deposited_amount: depositedAmount,
        is_wallet_settled: isWalletSettled,
        deposited_at: depositedAt,
        cashout_tx_id: cashoutTxId,
        delivery_attempts: asNumber(d.deliveryAttempts, 0),
        return_attempts: asNumber(d.returnAttempts, 0),
        total_attempts: asNumber(d.totalAttempts, 0),
        last_exception_code:
          d.exceptionCode !== undefined ? asNumber(d.exceptionCode, 0) : null,
        last_exception_reason: asString(d.exceptionReason),
        attempts_history: d.attempts ?? null,
        timeline: Array.isArray(d.timeline) ? d.timeline : [],
        star_name: asString(d.starName),
        star_phone: asString(d.starPhone),
        forward_specs: d.specs ?? null,
        return_specs: d.returnSpecs ?? null,
        parcels_status: d.parcelsStatus ?? null,
        allow_to_open_package: asBoolean(d.allowToOpenPackage, false),
        delivery_images: Array.isArray(d.deliveryImages)
          ? (d.deliveryImages.filter((x): x is string => typeof x === 'string'))
          : [],
        sla_deadline: asString(d.slaDeadline),
        is_delayed: asBoolean(d.isDelayed, false),
        raw_payload: d,
      },
      { onConflict: 'tracking_number' }
    )
    .select('id')
    .single()

  if (shipmentErr) {
    throw new Error(`Failed to upsert bosta_shipment: ${shipmentErr.message}`)
  }

  const shipmentId = upsertedShipment.id
  const ledgerRefBase = cashCycleId || `${resolvedTracking}-${stateCode}`

  if (type === 'EXCHANGE') {
    const specs = asRecord(d.specs)
    const packageDetails = asRecord(specs?.packageDetails)
    const pieceCount = Math.max(1, Math.min(500, Math.floor(asNumber(packageDetails?.itemsCount, 1))))
    const { error } = await supabase.rpc('sync_bosta_exchange_items', {
      p_shipment_id: shipmentId,
      p_count: pieceCount,
    })
    if (error) throw new Error(`Failed to sync exchange items: ${error.message}`)
  }

  // 3. State-Driven Inventory Deduction (SEND at states 21, 41, or 45)
  if (type === 'SEND' && [21, 41, 45].includes(stateCode)) {
    const { data: itemsToDeduct } = await supabase
      .from('order_items')
      .select('id, variant_id, is_stock_deducted')
      .eq('order_id', orderId)
      .eq('item_status', 'active')
      .eq('is_stock_deducted', false)

    for (const item of itemsToDeduct ?? []) {
      if (item.variant_id) {
        try {
          await supabase.rpc('deduct_order_item_fifo', {
            p_order_item_id: item.id,
          })
        } catch (err) {
          console.warn('FIFO deduction skipped/failed for item:', item.id, err)
        }
      }
    }
  }

  // 4. State- and settlement-driven money ledger rules
  // Treat wallet settlement as the point when Bosta COD reaches the money
  // ledger, even if the delivery's state was synced earlier.
  if ((stateCode === 45 || isWalletSettled) && type === 'SEND') {
    const codAmount = cashCycle ? asNumber(cashCycle.cod, currentCod) : currentCod
    const ledgerStatus: 'settled' | 'pending' = isWalletSettled
      ? 'settled'
      : 'pending'
    if (codAmount > 0) {
      const codEntry = {
        order_id: orderId,
        bosta_shipment_id: shipmentId,
        source: 'bosta_cod' as const,
        direction: 'inflow' as const,
        amount: codAmount,
        reference_number: `cod-${ledgerRefBase}`,
        status: ledgerStatus,
        notes: `Bosta COD delivered (${resolvedTracking})`,
      }
      const { data: existingCod } = await supabase
        .from('order_transactions')
        .select('id')
        .eq('bosta_shipment_id', shipmentId)
        .eq('source', 'bosta_cod')
        .eq('direction', 'inflow')
        .limit(1)
        .maybeSingle()

      const { error: codLedgerErr } = existingCod
        ? await supabase
            .from('order_transactions')
            .update(codEntry)
            .eq('id', existingCod.id)
        : await supabase.from('order_transactions').insert(codEntry)
      if (codLedgerErr) {
        throw new Error(`Failed to record Bosta COD in money ledger: ${codLedgerErr.message}`)
      }
    }

    const feeAmount = actualBostaFees > 0 ? actualBostaFees : estimatedFeeAfterVat
    if (feeAmount > 0) {
      const feeEntry = {
        order_id: orderId,
        bosta_shipment_id: shipmentId,
        source: 'bosta_fee' as const,
        direction: 'outflow' as const,
        amount: feeAmount,
        reference_number: `fee-${ledgerRefBase}`,
        status: ledgerStatus,
        notes: `Bosta shipping fee (${resolvedTracking})`,
      }
      const { data: existingFee } = await supabase
        .from('order_transactions')
        .select('id')
        .eq('bosta_shipment_id', shipmentId)
        .eq('source', 'bosta_fee')
        .eq('direction', 'outflow')
        .limit(1)
        .maybeSingle()

      const { error: feeLedgerErr } = existingFee
        ? await supabase
            .from('order_transactions')
            .update(feeEntry)
            .eq('id', existingFee.id)
        : await supabase.from('order_transactions').insert(feeEntry)
      if (feeLedgerErr) {
        throw new Error(`Failed to record Bosta fee in money ledger: ${feeLedgerErr.message}`)
      }
    }
  }

  const isReturnOrExchange =
    ['RTO', 'EXCHANGE', 'CUSTOMER_RETURN_PICKUP'].includes(type)
  if ((stateCode === 46 || isWalletSettled) && isReturnOrExchange) {
    if (flexIsCollected) {
      const flexAmt = cashCycle
        ? asNumber(cashCycle.flex_ship_amount, flexAmountToCollect)
        : flexAmountToCollect
      if (flexAmt > 0) {
        await saveShipmentLedgerEntry(supabase, {
          order_id: orderId,
          bosta_shipment_id: shipmentId,
          source: 'bosta_flexship',
          direction: 'inflow',
          amount: flexAmt,
          reference_number: `flex-${ledgerRefBase}`,
          status: isWalletSettled ? 'settled' : 'pending',
          notes: `Bosta FlexShip collected (${resolvedTracking})`,
        })
      }
    }

    if (type === 'EXCHANGE' && currentCod > 0) {
      await saveShipmentLedgerEntry(supabase, {
        order_id: orderId,
        bosta_shipment_id: shipmentId,
        source: 'bosta_cod',
        direction: 'inflow',
        amount: currentCod,
        reference_number: `exch-cod-${ledgerRefBase}`,
        status: isWalletSettled ? 'settled' : 'pending',
        notes: `Exchange COD difference (${resolvedTracking})`,
      })
    }

    const feeAmount = actualBostaFees > 0 ? actualBostaFees : estimatedFeeAfterVat
    if (feeAmount > 0) {
      await saveShipmentLedgerEntry(supabase, {
        order_id: orderId,
        bosta_shipment_id: shipmentId,
        source: 'bosta_fee',
        direction: 'outflow',
        amount: feeAmount,
        reference_number: `fee-${ledgerRefBase}`,
        status: isWalletSettled ? 'settled' : 'pending',
        notes: `Bosta ${type} fee (${resolvedTracking})`,
      })
    }

    if (stateCode === 46 && type !== 'EXCHANGE') {
      // Flag pending return disposition for manager review in UI only when
      // the return/exchange reaches the returned state.
      await supabase
        .from('shopify_orders')
        .update({ return_disposition_status: 'pending' })
        .eq('id', orderId)
        .eq('return_disposition_status', 'none')

      await supabase
        .from('order_items')
        .update({ return_disposition: 'pending' })
        .eq('order_id', orderId)
        .is('return_disposition', null)
    }
  }

  return {
    orderId,
    orderNumber,
    shipmentId,
    trackingNumber: resolvedTracking,
    type,
    stateCode,
  }
}

/**
 * Manual "Sync from Bosta" batch operation using POST /deliveries/search
 * followed by hydrating each delivery.
 */
export async function syncDeliveriesFromBosta(
  params?: BostaListDeliveriesParams,
  supabaseClient?: SupabaseClient
) {
  const searchRes = await deliveryService.getAll(params)
  const raw = asRecord(searchRes) ?? {}
  const dataObj = asRecord(raw.data)
  const listCandidate =
    (Array.isArray(raw.deliveries) && raw.deliveries) ||
    (Array.isArray(dataObj?.deliveries) && dataObj.deliveries) ||
    (Array.isArray(raw.data) && raw.data) ||
    []

  const results: Array<{ trackingNumber: string; ok: boolean; error?: string }> =
    []

  for (const entry of listCandidate) {
    const rec = asRecord(entry)
    const tracking = asString(rec?.trackingNumber)
    if (!tracking) continue

    try {
      await hydrateAndSyncBostaDelivery(tracking, supabaseClient, rec)
      results.push({ trackingNumber: tracking, ok: true })
    } catch (err) {
      results.push({
        trackingNumber: tracking,
        ok: false,
        error: err instanceof Error ? err.message : 'Sync failed',
      })
    }
  }

  return {
    totalFound: listCandidate.length,
    syncedCount: results.filter((r) => r.ok).length,
    failedCount: results.filter((r) => !r.ok).length,
    results,
  }
}
