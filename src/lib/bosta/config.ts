import { AppError } from '@/lib/api/response'

export type BostaConfig = {
  apiKey: string
  baseUrl: string
  defaultTimeoutMs: number
}

const DEFAULT_BOSTA_BASE_URL = 'https://app.bosta.co/api/v2'
const DEFAULT_TIMEOUT_MS = 15_000

export function getBostaConfig(): BostaConfig {
  if (typeof window !== 'undefined') {
    throw new Error('Bosta configuration can only be accessed on the server.')
  }

  const apiKey = process.env.BOSTA_API_KEY?.trim()
  if (!apiKey) {
    throw new AppError(
      'BOSTA_CONFIG_ERROR',
      'Bosta integration is not configured (missing BOSTA_API_KEY).',
      500
    )
  }

  const rawBaseUrl =
    process.env.BOSTA_BASE_URL?.trim() || DEFAULT_BOSTA_BASE_URL

  let parsedUrl: URL
  try {
    parsedUrl = new URL(rawBaseUrl)
  } catch {
    throw new AppError(
      'BOSTA_CONFIG_ERROR',
      'BOSTA_BASE_URL must be a valid URL.',
      500
    )
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new AppError(
      'BOSTA_CONFIG_ERROR',
      'BOSTA_BASE_URL must use http or https protocol.',
      500
    )
  }

  const normalizedBaseUrl = rawBaseUrl.replace(/\/+$/, '')

  return {
    apiKey,
    baseUrl: normalizedBaseUrl,
    defaultTimeoutMs: DEFAULT_TIMEOUT_MS,
  }
}
