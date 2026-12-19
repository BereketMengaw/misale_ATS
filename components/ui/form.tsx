'use client'

import { unstable_rethrow } from 'next/navigation'
import { startTransition, useActionState } from 'react'

/**
 * A server action behind a form that keeps what was typed.
 *
 * React empties a `<form action>` once the action returns, even when the action
 * refused. A parent's details typed during a phone call would be gone because
 * the budget had a comma in it. Submitting by hand skips that reset; with `action`
 * on the form too, React holds a tap made before the scripts arrive and runs it.
 */
export function useKeptForm<S>(
  action: (prev: S, formData: FormData) => Promise<S>,
  initial: S,
) {
  const [state, run, pending] = useActionState(async (prev: Awaited<S>, data: FormData) => {
    try {
      return await action(prev, data)
    } catch (err) {
      unstable_rethrow(err) // a redirect travels as an error
      // Usually the connection. Without this the page, and what he typed, is replaced.
      console.error(err)
      return { error: 'No answer came back. Check your internet, then look if it was done before you try again.' } as Awaited<S>
    }
  }, initial as Awaited<S>)

  return {
    state: state as S,
    pending,
    form: {
      action: run,
      onSubmit: (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const submitter = (e.nativeEvent as SubmitEvent).submitter
        const data = new FormData(e.currentTarget, submitter)
        startTransition(() => run(data))
      },
    },
  }
}

/** What the action said. Errors interrupt a screen reader; good news waits. */
export function FormMessage({ state, className = '' }: { state: { error?: string; ok?: string }; className?: string }) {
  return (
    <>
      {state.error && (
        <p role="alert" className={`rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800 ${className}`}>
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className={`rounded-md bg-green-50 px-3 py-2 text-sm font-medium text-green-800 ${className}`}>
          {state.ok}
        </p>
      )}
    </>
  )
}
