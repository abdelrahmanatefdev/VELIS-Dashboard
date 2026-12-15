import { NextResponse } from 'next/server'
import type { ZodError } from 'zod'
import { getAuthenticatedUser } from '@/lib/supabase/auth'

export class AppError extends Error {
  public readonly code: string
  public readonly statusCode: number
  public readonly details?: unknown

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    details?: unknown
  ) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }
}

export function apiSuccess<T>(
  data: T,
  status = 200,
  meta?: Record<string, unknown>
) {
  return NextResponse.json(
    meta ? { success: true, data, meta } : { success: true, data },
    { status }
  )
}

export function apiError(
  code: string,
  message: string,
  status = 400,
  details?: unknown
) {
  return NextResponse.json(
    {
      success: false,
      error: details !== undefined ? { code, message, details } : { code, message },
    },
    { status }
  )
}

export function apiValidationError(error: ZodError) {
  const fieldErrors = error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }))

  return apiError(
    'VALIDATION_ERROR',
    'Invalid request payload',
    400,
    fieldErrors
  )
}

export async function requireApiAuth() {
  const user = await getAuthenticatedUser()

  if (!user) {
    throw new AppError('UNAUTHORIZED', 'Authentication required', 401)
  }

  return user
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    throw new AppError('INVALID_JSON', 'Request body must be valid JSON', 400)
  }
}

export function handleApiError(error: unknown) {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      console.error('API 500 error:', error.code, error.message, error.details)
    }
    return apiError(error.code, error.message, error.statusCode, error.details)
  }

  console.error('Unhandled API error:', error)
  return apiError('INTERNAL_ERROR', 'An unexpected error occurred', 500)
}
