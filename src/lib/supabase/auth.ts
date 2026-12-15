
import { redirect } from 'next/navigation'
import { createClient } from './server'

export async function getAuthenticatedUser() {
  const supabase = await createClient()

  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims?.sub) {
    return null
  }

  return {
    id: data.claims.sub,
    email: data.claims.email as string | undefined,
  }
}

export async function requireAuth() {
  const user = await getAuthenticatedUser()

  if (!user) {
    redirect('/login')
  }

  return user
}
