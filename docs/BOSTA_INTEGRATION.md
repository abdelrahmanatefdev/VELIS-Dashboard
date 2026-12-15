# Bosta API v2 Integration Guide

This document describes the server-side Bosta API v2 integration layer in **Brand Dashboard**.

---

## 1. Architecture Overview

All communication with Bosta passes through a single, server-only HTTP client so authentication, error handling, timeouts, and caching are never duplicated.

```text
Client / Dashboard
   │  (authenticated via Supabase session cookie)
   ▼
src/app/api/bosta/...          ← Thin Next.js Route Handlers (auth + Zod validation)
   │
   ▼
src/services/bosta/...         ← Domain services (delivery, transaction, etc.)
   │
   ▼
src/lib/bosta/
   ├── endpoints.ts            ← Centralized endpoint specs & verification flags
   ├── client.ts               ← Centralized fetch wrapper (bostaRequest / bostaClient)
   ├── config.ts               ← Server-only env validation (BOSTA_API_KEY, BOSTA_BASE_URL)
   └── types.ts                ← Shared request, response, error, and domain types
```

---

## 2. Environment Configuration

Add the following variables to `.env.local` (already gitignored via `.env*`):

```env
BOSTA_API_KEY=your_api_key
BOSTA_BASE_URL=https://app.bosta.co/api/v2
```

- **Staging:** `https://stg-app.bosta.co/api/v2`
- **Production:** `https://app.bosta.co/api/v2` (default if `BOSTA_BASE_URL` is omitted)
- **Security:** Never prefix these variables with `NEXT_PUBLIC_`. `getBostaConfig()` throws if accessed in a browser context or if `BOSTA_API_KEY` is missing.

---

## 3. Authentication

- **Bosta Upstream Auth:** `bostaRequest()` automatically attaches:
  ```http
  Authorization: <BOSTA_API_KEY>
  Accept: application/json
  ```
  Bosta API v2 expects the raw API key in `Authorization` **without** a `Bearer ` prefix.
- **Internal API Route Auth:** Every `/api/bosta/*` route calls `requireApiAuth()` (Supabase Auth session check) and returns `401 UNAUTHORIZED` if the caller is not signed in.

---

## 4. Endpoint Verification Status

| Service Method | HTTP & Path | Status | Notes |
|---|---|---|---|
| `deliveryService.getAll(params)` | `POST /deliveries/search` | **Verified** | Body supports `type` (`SEND \| EXCHANGE \| CUSTOMER_RETURN_PICKUP \| RTO \| SIGN_AND_RETURN \| FXF_SEND`), `trackingNumbers`, `mobilePhones`, `businessReference`, and `stateCodes` (`string[]`). |
| `deliveryService.getById(trackingNumber)` | `GET /deliveries/business/{trackingNumber}` | **Verified** | Fetches a single delivery by its `trackingNumber`. |
| `transactionService.getAll(businessId)` | `GET /businesses/{businessId}/transactions` | **Verified** | Supports `page`, `limit`, `from`, `to` query params. |
| `BOSTA_ENDPOINTS.deliveries.getTracking` | `GET /deliveries/{trackingNumber}/tracking` | **Verified** | Available in `endpoints.ts` for future use. |
| `BOSTA_ENDPOINTS.deliveries.getAwb` | `GET /deliveries/awb/{deliveryId}` | **Verified** | Available in `endpoints.ts` for future use. |

---

## 5. Extending the Integration

### Adding a New Endpoint
Add an entry to `BOSTA_ENDPOINTS` in `src/lib/bosta/endpoints.ts`:

```ts
deliveries: {
  // ...
  create: (): BostaEndpointSpec => ({
    method: 'POST',
    path: '/deliveries?apiVersion=1',
    verified: true,
    notes: 'Create a new delivery.',
  }),
}
```

### Creating a New Service
Create `src/services/bosta/<domain>.service.ts` and call `bostaRequest` or `bostaClient` (never call `fetch` directly):

```ts
import { bostaRequest } from '@/lib/bosta/client'
import { BOSTA_ENDPOINTS } from '@/lib/bosta/endpoints'
```

---

## 6. Calling the Internal Next.js API Routes

All routes return the standard envelope `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`.

- `GET /api/bosta/deliveries?page=1&limit=20&trackingNumbers=...`
- `POST /api/bosta/deliveries`
- `GET /api/bosta/deliveries/{id}`
- `GET /api/bosta/transactions/{businessId}?page=1&limit=20&from=...&to=...`
- `POST /api/bosta/webhook` (called by Bosta servers on order state changes; verified via `BOSTA_WEBHOOK_SECRET` against `Authorization` or `x-bosta-webhook-secret`)

---

## 7. Testing the Integration

1. Add `BOSTA_API_KEY` and `BOSTA_BASE_URL` to `.env.local`.
2. Start the dev server (`npm run dev`) and sign in at `/login`.
3. Test from the browser console or `curl` (with your session cookie):
   ```bash
   curl -i http://localhost:3000/api/bosta/deliveries
   ```
   - Without a session cookie: returns `401 UNAUTHORIZED`.
   - With a session cookie and missing `BOSTA_API_KEY`: returns `500 BOSTA_CONFIG_ERROR` without leaking credentials.
   - With a valid session and `BOSTA_API_KEY`: forwards to Bosta and returns `{ success: true, data: ... }` or preserves Bosta's HTTP status and error message.
