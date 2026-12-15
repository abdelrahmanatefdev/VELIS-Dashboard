import { AppError } from '@/lib/api/response'
import { getBostaConfig } from './config'
import type { BostaApiErrorPayload, BostaRequestOptions } from './types'

export class BostaApiError extends AppError {
  public readonly bostaStatus: number
  public readonly bostaPayload?: BostaApiErrorPayload

  constructor(
    message: string,
    statusCode: number,
    bostaPayload?: BostaApiErrorPayload
  ) {
    super('BOSTA_API_ERROR', message, statusCode, bostaPayload)
    this.name = 'BostaApiError'
    this.bostaStatus = statusCode
    this.bostaPayload = bostaPayload
  }
}

function buildBostaUrl(
  baseUrl: string,
  path: string,
  query?: BostaRequestOptions['query']
): string {
  // Prevent SSRF / arbitrary external URL injection
  if (!path.startsWith('/') || path.includes('://') || path.startsWith('//')) {
    throw new AppError(
      'BOSTA_INVALID_PATH',
      'Bosta request path must be a relative API path starting with "/".',
      400
    )
  }

  const url = new URL(`${baseUrl}${path}`)

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value))
      }
    }
  }

  return url.toString()
}

function extractBostaErrorDetails(
  rawBody: unknown,
  status: number,
  statusText: string
): BostaApiErrorPayload {
  if (rawBody && typeof rawBody === 'object') {
    const record = rawBody as Record<string, unknown>
    const message =
      (typeof record.message === 'string' && record.message) ||
      (typeof record.error === 'string' && record.error) ||
      `Bosta API returned HTTP ${status} (${statusText})`

    const errorCode =
      typeof record.errorCode === 'string' || typeof record.errorCode === 'number'
        ? record.errorCode
        : typeof record.code === 'string' || typeof record.code === 'number'
          ? record.code
          : undefined

    return {
      statusCode: status,
      message,
      errorCode,
      details: rawBody,
    }
  }

  if (typeof rawBody === 'string' && rawBody.trim().length > 0) {
    return {
      statusCode: status,
      message: rawBody.trim(),
    }
  }

  return {
    statusCode: status,
    message: `Bosta API returned HTTP ${status} (${statusText})`,
  }
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) {
    return null
  }

  const text = await response.text()
  if (!text || text.trim().length === 0) {
    return null
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text) as unknown
    } catch {
      return text
    }
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

export async function bostaRequest<T = unknown>(
  options: BostaRequestOptions
): Promise<T> {
  if (typeof window !== 'undefined') {
    throw new Error('bostaRequest can only be executed on the server.')
  }

  const config = getBostaConfig()
  const targetUrl = buildBostaUrl(config.baseUrl, options.path, options.query)
  const timeoutMs = options.timeoutMs ?? config.defaultTimeoutMs

  const timeoutController = new AbortController()
  const timeoutId = setTimeout(() => {
    timeoutController.abort(new Error('Bosta API request timed out'))
  }, timeoutMs)

  const combinedSignal = options.signal
    ? AbortSignal.any([options.signal, timeoutController.signal])
    : timeoutController.signal

  const headers = new Headers(options.headers)
  // Bosta API v2 uses the raw API key in Authorization without a Bearer prefix
  headers.set('Authorization', config.apiKey)
  headers.set('Accept', 'application/json')

  let bodyPayload: string | undefined
  if (options.body !== undefined && options.method !== 'GET') {
    headers.set('Content-Type', 'application/json')
    bodyPayload = JSON.stringify(options.body)
  }

  try {
    const response = await fetch(targetUrl, {
      method: options.method,
      headers,
      body: bodyPayload,
      cache: options.cache ?? 'no-store',
      signal: combinedSignal,
    })

    const parsedBody = await parseResponseBody(response)

    if (!response.ok) {
      const errorPayload = extractBostaErrorDetails(
        parsedBody,
        response.status,
        response.statusText
      )
      throw new BostaApiError(
        errorPayload.message,
        response.status,
        errorPayload
      )
    }

    return parsedBody as T
  } catch (error) {
    if (error instanceof BostaApiError || error instanceof AppError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      const timedOut = timeoutController.signal.aborted
      throw new AppError(
        timedOut ? 'BOSTA_TIMEOUT' : 'BOSTA_ABORTED',
        timedOut
          ? `Bosta API request timed out after ${timeoutMs}ms`
          : 'Bosta API request was aborted',
        timedOut ? 504 : 499
      )
    }

    // Never log or expose headers/credentials in error messages
    throw new AppError(
      'BOSTA_NETWORK_ERROR',
      'Failed to communicate with Bosta API.',
      502
    )
  } finally {
    clearTimeout(timeoutId)
  }
}

export const bostaClient = {
  get: <T = unknown>(
    path: string,
    options?: Omit<BostaRequestOptions, 'method' | 'path'>
  ) => bostaRequest<T>({ ...options, method: 'GET', path }),

  post: <T = unknown>(
    path: string,
    body?: unknown,
    options?: Omit<BostaRequestOptions, 'method' | 'path' | 'body'>
  ) => bostaRequest<T>({ ...options, method: 'POST', path, body }),

  put: <T = unknown>(
    path: string,
    body?: unknown,
    options?: Omit<BostaRequestOptions, 'method' | 'path' | 'body'>
  ) => bostaRequest<T>({ ...options, method: 'PUT', path, body }),

  patch: <T = unknown>(
    path: string,
    body?: unknown,
    options?: Omit<BostaRequestOptions, 'method' | 'path' | 'body'>
  ) => bostaRequest<T>({ ...options, method: 'PATCH', path, body }),

  delete: <T = unknown>(
    path: string,
    options?: Omit<BostaRequestOptions, 'method' | 'path'>
  ) => bostaRequest<T>({ ...options, method: 'DELETE', path }),
}

