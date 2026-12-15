import { bostaRequest } from '@/lib/bosta/client'
import { BOSTA_ENDPOINTS } from '@/lib/bosta/endpoints'
import type {
  BostaApiResponse,
  BostaListTransactionsParams,
  BostaTransaction,
} from '@/lib/bosta/types'

/**
 * Retrieves financial transactions for a specific Bosta business.
 * Endpoint: GET /businesses/{businessId}/transactions (verified).
 */
export async function getAllTransactions(
  businessId: string,
  params?: BostaListTransactionsParams,
  signal?: AbortSignal
): Promise<BostaApiResponse<BostaTransaction[]>> {
  const endpoint = BOSTA_ENDPOINTS.transactions.listByBusiness(businessId)

  return bostaRequest<BostaApiResponse<BostaTransaction[]>>({
    method: endpoint.method,
    path: endpoint.path,
    query: params,
    signal,
  })
}

export const transactionService = {
  getAll: getAllTransactions,
}
