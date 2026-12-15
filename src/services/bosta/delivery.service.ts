import { bostaRequest } from '@/lib/bosta/client'
import { BOSTA_ENDPOINTS } from '@/lib/bosta/endpoints'
import type {
  BostaApiResponse,
  BostaDelivery,
  BostaListDeliveriesParams,
} from '@/lib/bosta/types'

/**
 * Retrieves deliveries/orders from Bosta.
 *
 * Note: Uses BOSTA_ENDPOINTS.deliveries.list() which is currently marked
 * unverified for unfiltered list-all requests and isolated in endpoints.ts.
 */
export async function getAllDeliveries(
  params?: BostaListDeliveriesParams,
  signal?: AbortSignal
): Promise<BostaApiResponse<BostaDelivery[]>> {
  const endpoint = BOSTA_ENDPOINTS.deliveries.list()

  return bostaRequest<BostaApiResponse<BostaDelivery[]>>({
    method: endpoint.method,
    path: endpoint.path,
    body: endpoint.method === 'POST' ? (params ?? {}) : undefined,
    query:
      endpoint.method === 'GET'
        ? (params as Record<string, string | number | boolean | undefined>)
        : undefined,
    signal,
  })
}

/**
 * Retrieves a single delivery by ID from Bosta.
 *
 * Note: Uses BOSTA_ENDPOINTS.deliveries.getById() which is currently marked
 * unverified and isolated in endpoints.ts.
 */
export async function getDeliveryById(
  id: string,
  signal?: AbortSignal
): Promise<BostaApiResponse<BostaDelivery>> {
  const endpoint = BOSTA_ENDPOINTS.deliveries.getById(id)

  return bostaRequest<BostaApiResponse<BostaDelivery>>({
    method: endpoint.method,
    path: endpoint.path,
    signal,
  })
}

export const deliveryService = {
  getAll: getAllDeliveries,
  getById: getDeliveryById,
}
