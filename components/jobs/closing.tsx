'use client'

import { approveAndPost, closeJob } from '@/app/(dash)/dashboard/jobs/actions'
import { Button } from '@/components/ui/button'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import type { ActionState } from '@/components/ui/action-form'
import { useShowResult } from '@/components/ui/show-result'
import { CLOSE_REASONS } from '@/lib/placements/options'

/** Ends a job nobody was hired for. Its channel posts change, so it asks first. */
export function CloseJobForm({ jobId, posts, asked, retry = false }: {
  jobId: number; posts: number; asked: number; retry?: boolean
}) {
  const { state, form } = useKeptForm(closeJob, {})
  const what = [
    posts > 0 ? `${posts} channel post${posts === 1 ? '' : 's'} will say the job is closed.` : '',
    'Tutors cannot apply any more.',
    asked > 0 ? `${asked} tutor${asked === 1 ? '' : 's'} you asked will not be told by the bot.` : '',
  ].filter(Boolean).join(' ')

  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="id" value={jobId} />
      <fieldset>
        <legend className="text-sm font-semibold">Why are you closing it?</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {CLOSE_REASONS.map((r) => (
            <label key={r.value} className="chip">
              <input type="radio" name="reason" value={r.value} required className="sr-only" />{r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-neutral-600">{what}</p>
      <FormMessage state={state} />
      <Button variant="secondary" pendingLabel="Closing…" confirm={`Close this job? ${what}`}>
        {retry ? 'Close again' : 'Close job'}
      </Button>
    </form>
  )
}

/** Approve and publish together: the two taps he makes most. Once approved, the same form posts to the channels left. */
export function ApproveAndPost({ jobId, channels, label = 'Approve and post' }: {
  jobId: number; channels: { id: number; title: string; kind: string }[]; label?: string
}) {
  const show = useShowResult()
  // This form goes once every channel has its post, so the answer is kept elsewhere.
  const { state, form } = useKeptForm(async (prev: ActionState, data: FormData) => {
    const result = await approveAndPost(prev, data)
    show(result)
    return {}
  }, {} as ActionState)
  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="id" value={jobId} />
      <Button variant="next" size="lg" pendingLabel="Posting…" className="w-full sm:w-auto">{label}</Button>
      <fieldset>
        <legend className="text-sm text-neutral-600">It goes to:</legend>
        {channels.map((c) => (
          <label key={c.id} className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" name="channelIds" value={c.id} defaultChecked />
            <span>{c.title} <span className="font-normal text-neutral-600">{c.kind === 'bot_admin' ? 'the bot posts it' : 'you post it by hand'}</span></span>
          </label>
        ))}
      </fieldset>
      <FormMessage state={state} />
    </form>
  )
}
