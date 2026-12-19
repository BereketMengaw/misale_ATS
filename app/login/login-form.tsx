'use client'

import { useActionState } from 'react'
import { signIn } from './actions'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/styles'

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, {} as { error?: string })

  return (
    <form action={action} className="mt-6 space-y-3">
      <input type="hidden" name="next" value={next} />
      <label className="block text-sm font-semibold">
        Email
      <input
        name="email"
        type="email"
        autoComplete="username"
        required
        className={`mt-1 font-normal ${inputClass}`}
      />
      </label>
      <label className="block text-sm font-semibold">
        Password
      <input
        name="password"
        type="password"
        autoComplete="current-password"
        required
        className={`mt-1 font-normal ${inputClass}`}
      />
      </label>
      {state?.error && <p className="text-sm font-medium text-red-700" role="alert">{state.error}</p>}
      <Button variant="next" size="lg" pendingLabel="Signing in…" className="w-full">
        Sign in
      </Button>
    </form>
  )
}
