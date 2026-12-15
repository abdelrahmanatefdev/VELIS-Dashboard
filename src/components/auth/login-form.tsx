'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function LoginForm() {
  const router = useRouter()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    setError('')
    setLoading(true)

    const supabase = createClient()

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (signInError) {
      setError('Invalid email or password.')
      setLoading(false)
      return
    }

    router.replace('/dashboard')
    router.refresh()
  }

  return (
    <form onSubmit={handleLogin} className="space-y-3.5">
      <div>
        <label
          htmlFor="email"
          className="mb-1 block text-xs font-semibold text-[#480512]"
        >
          Email
        </label>

        <input
          id="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-[#6D0B1E]/25 bg-white/85 px-3.5 py-2 text-sm text-[#2A040C] placeholder:text-[#6D0B1E]/40 outline-none transition focus:border-[#6D0B1E] focus:ring-2 focus:ring-[#6D0B1E]/20"
          placeholder="manager@velis.com"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="mb-1 block text-xs font-semibold text-[#480512]"
        >
          Password
        </label>

        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-xl border border-[#6D0B1E]/25 bg-white/85 px-3.5 py-2 text-sm text-[#2A040C] placeholder:text-[#6D0B1E]/40 outline-none transition focus:border-[#6D0B1E] focus:ring-2 focus:ring-[#6D0B1E]/20"
          placeholder="••••••••"
        />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-600/10 px-2.5 py-1.5 text-center text-xs font-medium text-red-800"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-[#6D0B1E] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#6D0B1E]/25 transition hover:bg-[#530816] disabled:opacity-50"
      >
        {loading ? 'Signing in...' : 'Sign In'}
      </button>
    </form>
  )
}
