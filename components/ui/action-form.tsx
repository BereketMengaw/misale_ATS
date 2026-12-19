'use client'

import type { ReachState } from '@/lib/action-state'
import { FormMessage, useKeptForm } from './form'
import { useShowResult } from './show-result'

export type ActionState = { error?: string; ok?: string }

/**
 * A form whose server action can refuse, and say so.
 *
 * Plain `<form action={serverAction}>` throws the result away, so an action
 * that declined to do anything looked exactly like one that worked — which is
 * how "Ask top 1" could leave the button sitting there with no explanation.
 */
export function ActionForm({
  action,
  fields,
  children,
  className = '',
  keep = false,
  about,
  askAgainJob,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>
  /** Hidden inputs the action needs, as name → value. */
  fields: Record<string, string | number>
  children: React.ReactNode
  className?: string
  /** The row goes once its work is done: show the answer where it stays, not here. */
  keep?: boolean
  /** What a kept answer is about, as its row is no longer there to say so. */
  about?: string
  /** The job to offer "Ask again" for, when the action could not reach somebody. */
  askAgainJob?: number
}) {
  const show = useShowResult()
  const { state, form } = useKeptForm(async (prev: ActionState, data: FormData) => {
    const result: ReachState = await action(prev, data)
    if (!keep) return result
    const missed = result.notReached ?? []
    const say = (text?: string) => text && about ? `${about}: ${text}` : text
    show({
      ok: say(result.ok), error: say(result.error),
      askAgain: askAgainJob && missed.length > 0 ? { jobId: askAgainJob, names: missed.map((m) => m.name) } : undefined,
    })
    return {}
  }, {} as ActionState)

  return (
    <form {...form} className={className}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <FormMessage state={state} className="mt-2" />
    </form>
  )
}
