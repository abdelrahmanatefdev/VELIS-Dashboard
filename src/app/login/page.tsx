import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import LoginForm from '@/components/auth/login-form'

function LoginFormFallback() {
  return (
    <div className="space-y-3.5" aria-label="Loading login form">
      <div className="h-10 w-full rounded-xl bg-[#6D0B1E]/10" />
      <div className="h-10 w-full rounded-xl bg-[#6D0B1E]/10" />
      <div className="h-10 w-full rounded-xl bg-[#6D0B1E]/20" />
    </div>
  )
}

async function AuthenticatedLoginForm() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()

  if (data?.claims?.sub) {
    redirect('/dashboard')
  }

  return <LoginForm />
}

export default function LoginPage() {
  return (
    <main
      className="relative flex min-h-screen items-center justify-center bg-cover bg-center bg-no-repeat p-4"
      style={{ backgroundImage: "url('/images/velis-wallpaper.png')" }}
    >
      <div className="absolute inset-0 bg-[#2A040C]/10" />

      <div className="relative z-10 flex aspect-square w-full max-w-[360px] flex-col justify-between rounded-2xl border border-[#6D0B1E]/20 bg-white/70 p-7 shadow-[0_24px_60px_-15px_rgba(72,5,18,0.32)] backdrop-blur-md">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#6D0B1E]">
            VELIS
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-[#2A040C]">
            Manager Sign In
          </h1>
        </div>

        <Suspense fallback={<LoginFormFallback />}>
          <AuthenticatedLoginForm />
        </Suspense>

        <p className="text-center text-[11px] font-medium text-[#6D0B1E]/70">
          Brand Management Portal
        </p>
      </div>
    </main>
  )
}
