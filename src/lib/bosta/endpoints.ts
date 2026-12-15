import type { BostaHttpMethod } from './types'

export type BostaEndpointSpec = {
  method: BostaHttpMethod
  path: string
  verified: boolean
  notes: string
}

/**
 * Centralized Bosta API v2 endpoint definitions.
 */
export const BOSTA_ENDPOINTS = {
  deliveries: {
    list: (): BostaEndpointSpec => ({
      method: 'POST',
      path: '/deliveries/search',
      verified: true,
      notes:
        'Verified Bosta v2 search deliveries endpoint. Accepts type, trackingNumbers, mobilePhones, businessReference, and stateCodes in the JSON body.',
    }),
    getById: (trackingNumber: string): BostaEndpointSpec => ({
      method: 'GET',
      path: `/deliveries/business/${encodeURIComponent(trackingNumber)}`,
      verified: true,
      notes:
        'Verified Bosta v2 single delivery lookup by trackingNumber.',
    }),
    getTracking: (trackingNumber: string): BostaEndpointSpec => ({
      method: 'GET',
      path: `/deliveries/${encodeURIComponent(trackingNumber)}/tracking`,
      verified: true,
      notes: 'Verified Bosta v2 tracking timeline endpoint.',
    }),
    getAwb: (deliveryId: string): BostaEndpointSpec => ({
      method: 'GET',
      path: `/deliveries/awb/${encodeURIComponent(deliveryId)}`,
      verified: true,
      notes: 'Verified Bosta v2 single Air Waybill endpoint.',
    }),
  },
  transactions: {
    listByBusiness: (businessId: string): BostaEndpointSpec => ({
      method: 'GET',
      path: `/businesses/${encodeURIComponent(businessId)}/transactions`,
      verified: true,
      notes:
        'Verified Bosta v2 business transactions endpoint supporting page, limit, from, and to query parameters.',
    }),
  },
} as const
