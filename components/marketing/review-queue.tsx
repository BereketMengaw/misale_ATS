'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { reviewAssignment } from '@/app/(dash)/dashboard/marketing/actions'
import { Icon } from '@/components/icon'
import type { ActionState } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { buttonClass } from '@/components/ui/styles'
import { REJECT_REASONS } from '@/lib/marketing/options'

export type ReviewPhoto = {
  id: number; school: string; place: string; mapUrl: string; worker: string; campaign: string
  flyers: number; day: string; pay: string; photoUrl: string | null
}

/** One photo, two big buttons, and the next photo. */
export function ReviewQueue({ photos }: { photos: ReviewPhoto[] }) {
  const router = useRouter()
  const [skipped, setSkipped] = useState<number[]>([])
  const [done, setDone] = useState<number[]>([])
  const [rejecting, setRejecting] = useState(false)
  const [broken, setBroken] = useState<string | null>(null)
  const top = useRef<HTMLDivElement>(null)

  const { state, form, pending } = useKeptForm(async (prev: ActionState, data: FormData) => {
    const result = await reviewAssignment(prev, data)
    if (result.ok) {
      // Moves on at once; the server's shorter list arrives a moment later.
      setDone((d) => [...d, Number(data.get('assignmentId'))])
      setRejecting(false)
    }
    return result
  }, {})

  // Skipped ones go to the back, in the order they were skipped.
  const left = photos.filter((p) => !done.includes(p.id))
  const queue = [
    ...left.filter((p) => !skipped.includes(p.id)),
    ...skipped.flatMap((id) => left.filter((p) => p.id === id)),
  ]
  const p = queue[0]
  const following = queue[1]

  useEffect(() => { top.current?.scrollIntoView({ block: 'nearest' }) }, [p?.id])

  if (!p) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white px-5 py-10 text-center">
        <FormMessage state={state} className="mx-auto mb-5 max-w-md" />
        <p className="font-display text-2xl font-bold">All photos are checked.</p>
        <p className="mx-auto mb-5 mt-2 max-w-sm text-sm text-neutral-600">
          New ones come here when a worker sends a photo. Approved schools are now waiting to be paid.
        </p>
        <a href="/dashboard/marketing/workers" className={buttonClass(done.length ? 'next' : 'secondary')}>Pay workers</a>
      </div>
    )
  }

  const usable = p.photoUrl !== null && broken !== p.photoUrl

  return (
    <div ref={top} className="scroll-mt-4 space-y-3">
      <FormMessage state={state} />
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
        {usable ? (
          <a href={p.photoUrl!} target="_blank" rel="noreferrer" className="block bg-ink" aria-label="Open the photo full size">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={p.id} src={p.photoUrl!} alt={`Photo sent by ${p.worker} for ${p.school}`}
              onError={() => setBroken(p.photoUrl)} className="mx-auto h-[42vh] w-full object-contain lg:h-[52vh]"
            />
          </a>
        ) : (
          <div className="flex h-56 flex-col items-center justify-center gap-3 bg-neutral-100 px-4 text-center text-sm">
            <p>The photo did not open. Photo links stop working after ten minutes.</p>
            <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => { setBroken(null); router.refresh() }}>
              Load it again
            </button>
          </div>
        )}
        <div className="p-4">
          <div className="flex items-start justify-between gap-3">
            <h2 className="break-words text-lg font-bold leading-snug">{p.school}</h2>
            <span className="shrink-0 text-sm font-semibold text-neutral-600">{queue.length} left</span>
          </div>
          <p className="text-sm text-neutral-600">{p.worker} · {p.flyers} flyers · {p.day} · {p.pay}</p>
          <p className="text-sm text-neutral-600">
            {[p.place, p.campaign].filter(Boolean).join(' · ')} ·{' '}
            <a href={p.mapUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">Map</a>
          </p>
        </div>
      </div>

      <form {...form} className="sticky-bar mb-2 rounded-xl border border-ink bg-white p-3 shadow-lg">
        <input type="hidden" name="assignmentId" value={p.id} />
        {rejecting ? (
          <div className="space-y-2">
            <input type="hidden" name="verdict" value="reject" />
            <p className="text-sm font-semibold">Why? {p.worker} is sent this and asked for a new photo.</p>
            {REJECT_REASONS.map((r) => (
              <button
                key={r.value} name="reason" value={r.value} disabled={pending}
                className={`${buttonClass('secondary')} w-full !justify-start !text-left`}
              >
                {r.label}
              </button>
            ))}
            <button type="button" onClick={() => setRejecting(false)} disabled={pending} className={buttonClass('ghost')}>Back</button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setRejecting(true)} disabled={pending} className={buttonClass('secondary', 'lg')}>
                <Icon name="close" /> Reject
              </button>
              {usable ? (
                <Button variant="next" size="lg" name="verdict" value="approve" pendingLabel="Saving…"><Icon name="check" /> Approve</Button>
              ) : (
                <p className="flex items-center justify-center rounded-md bg-neutral-100 px-2 text-center text-sm text-neutral-600">See it first</p>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-xs text-neutral-600">The worker is told straight away.</p>
              {queue.length > 1 && (
                <button type="button" disabled={pending} onClick={() => setSkipped((s) => [...s.filter((id) => id !== p.id), p.id])} className={buttonClass('ghost', 'sm')}>
                  Skip
                </button>
              )}
            </div>
          </>
        )}
      </form>

      {/* Fetched early, so the next photo is already there. */}
      {following?.photoUrl && <link rel="preload" as="image" href={following.photoUrl} />}
    </div>
  )
}
