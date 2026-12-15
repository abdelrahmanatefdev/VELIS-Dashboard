export type BostaStateCategory =
  | 'new'
  | 'in_progress'
  | 'delivered'
  | 'returned'
  | 'exception'
  | 'unsuccessful'

export type BostaStateDefinition = {
  code: number
  name: string
  dashboardState: string
  category: BostaStateCategory
  description: string
}

/**
 * Bosta Delivery & Order State Codes (per docs.bosta.co).
 *
 * Contextual notes:
 * - State 41 ("Picked up") means "Out for delivery" for SEND,
 *   and "Out for return" for CRP / RTO / EXCHANGE.
 * - State 46 ("Returned to business") is the successful terminal state
 *   for EXCHANGE / CRP / RTO return flows.
 */
export const BOSTA_STATE_CODES = {
  10: {
    code: 10,
    name: 'Pickup requested',
    dashboardState: 'New',
    category: 'new',
    description:
      'Order has been created and pickup is requested (all types except Cash Collection).',
  },
  20: {
    code: 20,
    name: 'Route Assigned',
    dashboardState: 'In progress',
    category: 'in_progress',
    description: 'A courier route has been assigned for the order.',
  },
  21: {
    code: 21,
    name: 'Picked up from business',
    dashboardState: 'Picked up',
    category: 'in_progress',
    description: 'Order has been picked up from the business (SEND, EXCHANGE).',
  },
  22: {
    code: 22,
    name: 'Picking up from consignee',
    dashboardState: 'Heading to customer',
    category: 'in_progress',
    description:
      'Courier is heading to pick up from consignee (CRP, EXCHANGE).',
  },
  23: {
    code: 23,
    name: 'Picked up from consignee',
    dashboardState: 'Picked up',
    category: 'in_progress',
    description: 'Shipment has been picked up from the consignee.',
  },
  24: {
    code: 24,
    name: 'Received at warehouse',
    dashboardState: 'In progress',
    category: 'in_progress',
    description: 'Shipment has been received at a Bosta warehouse/hub.',
  },
  30: {
    code: 30,
    name: 'In transit between Hubs',
    dashboardState: 'In progress',
    category: 'in_progress',
    description: 'Shipment is in transit between Bosta hubs.',
  },
  40: {
    code: 40,
    name: 'Picking up',
    dashboardState: 'Heading to customer',
    category: 'in_progress',
    description:
      'Courier is out to collect cash from the end customer (Cash Collection).',
  },
  41: {
    code: 41,
    name: 'Picked up',
    dashboardState: 'Heading to customer',
    category: 'in_progress',
    description:
      'Out for delivery (SEND) or out for return (CRP, RTO, EXCHANGE).',
  },
  45: {
    code: 45,
    name: 'Delivered',
    dashboardState: 'Delivered',
    category: 'delivered',
    description: 'Shipment was successfully delivered to the customer.',
  },
  46: {
    code: 46,
    name: 'Returned to business',
    dashboardState: 'Returned',
    category: 'returned',
    description:
      'Shipment was returned back to the business (RTO, CRP, EXCHANGE).',
  },
  47: {
    code: 47,
    name: 'Exception',
    dashboardState: 'Exception',
    category: 'exception',
    description:
      'Delivery or pickup attempt failed due to an exception (see exceptionReason / exceptionCode).',
  },
  48: {
    code: 48,
    name: 'Terminated',
    dashboardState: 'Terminated',
    category: 'unsuccessful',
    description:
      'Order terminated (e.g., failed 3 attempts to pick up a return or collect cash).',
  },
  49: {
    code: 49,
    name: 'Canceled',
    dashboardState: 'Canceled',
    category: 'unsuccessful',
    description: 'Order was canceled.',
  },
  60: {
    code: 60,
    name: 'Returned to stock',
    dashboardState: 'Returned',
    category: 'returned',
    description: 'Fulfillment item was returned to stock.',
  },
  100: {
    code: 100,
    name: 'Lost',
    dashboardState: 'Unsuccessful',
    category: 'unsuccessful',
    description: 'Shipment was marked as lost.',
  },
  101: {
    code: 101,
    name: 'Damaged',
    dashboardState: 'Unsuccessful',
    category: 'unsuccessful',
    description: 'Shipment was marked as damaged.',
  },
  102: {
    code: 102,
    name: 'Investigation',
    dashboardState: 'In progress',
    category: 'exception',
    description: 'Shipment is under investigation.',
  },
  103: {
    code: 103,
    name: 'Awaiting your action',
    dashboardState: 'Exception',
    category: 'exception',
    description:
      'Failed 3 attempts to return shipment to business; awaiting merchant action.',
  },
} as const satisfies Record<number, BostaStateDefinition>

export type BostaStateCode = keyof typeof BOSTA_STATE_CODES

export function getBostaStateInfo(code: number): BostaStateDefinition | null {
  return (
    (BOSTA_STATE_CODES as Record<number, BostaStateDefinition>)[code] ?? null
  )
}
