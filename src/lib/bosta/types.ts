export type BostaHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type BostaQueryParams = Record<
  string,
  string | number | boolean | null | undefined
>

export type BostaRequestOptions = {
  method: BostaHttpMethod
  path: string
  query?: BostaQueryParams
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  timeoutMs?: number
  cache?: RequestCache
}

export type BostaPaginationMeta = {
  page?: number
  limit?: number
  total?: number
  totalPages?: number
  [key: string]: unknown
}

export type BostaApiResponse<T = unknown> = {
  success?: boolean
  message?: string
  data?: T
  [key: string]: unknown
}

export type BostaApiErrorPayload = {
  statusCode: number
  message: string
  errorCode?: string | number
  details?: unknown
}

/**
 * Unverified/partial Bosta Delivery shape.
 * Uses an index signature so undocumented fields are preserved safely
 * without inventing unverified properties.
 */
export type BostaDelivery = Record<string, unknown>

/**
 * Unverified/partial Bosta Transaction shape.
 * Uses an index signature so undocumented fields are preserved safely
 * without inventing unverified properties.
 */
export type BostaTransaction = Record<string, unknown>

export type BostaDeliveryType =
  | 'SEND'
  | 'EXCHANGE'
  | 'CUSTOMER_RETURN_PICKUP'
  | 'RTO'
  | 'SIGN_AND_RETURN'
  | 'FXF_SEND'

export type BostaListDeliveriesParams = {
  type?: BostaDeliveryType
  trackingNumbers?: string
  mobilePhones?: string
  businessReference?: string
  stateCodes?: string[]
  page?: number
  limit?: number
}

export type BostaListTransactionsParams = {
  page?: number
  limit?: number
  from?: string
  to?: string
}

/**
 * Webhook payload pushed by Bosta when a delivery/order state changes.
 * Reference: https://docs.bosta.co/docs/how-to/get-delivery-status-via-webhook
 */
export type BostaWebhookPayload = {
  _id: string
  trackingNumber: string
  state: number
  type: BostaDeliveryType | string
  cod?: number
  timeStamp: number
  isConfirmedDelivery?: boolean
  deliveryPromiseDate?: string
  exceptionReason?: string
  exceptionCode?: number
  businessReference?: string
  numberOfAttempts?: number
  [key: string]: unknown
}
