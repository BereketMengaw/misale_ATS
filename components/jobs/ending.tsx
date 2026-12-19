'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { endPlacement, findReplacement, type ReplacementState } from '@/app/(dash)/dashboard/jobs/actions'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { inputClass, type Variant } from '@/components/ui/styles'
import { END_REASONS } from '@/lib/placements/options'

/** The last day decides what the family is billed, so it is asked, never assumed from the tap. */
export function EndPlacementForm({ placementId, today, variant = 'primary' }: {
  placementId: number; today: string; variant?: Variant
}) {
  const { state, form } = useKeptForm(endPlacement, {})
  const [day, setDay] = useState(today)

  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="placementId" value={placementId} />
      <Field label="Last day of lessons">
        <input type="date" name="lastDay" value={day} onChange={(e) => setDay(e.target.value)} required className={`mt-1 ${inputClass}`} />
      </Field>
      <fieldset>
        <legend className="text-sm font-semibold">Why?</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {END_REASONS.map((r) => (
            <label key={r.value} className="chip">
              <input type="radio" name="reason" value={r.value} required className="sr-only" />{r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-neutral-600">
        The family is not billed for any month after this day. The month it falls in is billed in full, and marked for you to check.
      </p>
      <FormMessage state={state} />
      <Button
        variant={variant} pendingLabel="Ending…"
        confirm={`End this placement, last day ${day}? Bills after that month stop, and drafts for later months are cancelled. Nobody is messaged, so ring the family and the tutor yourself.`}
      >
        End placement
      </Button>
    </form>
  )
}

/** A new draft job for the same family. Tapping twice gives the same job. */
export function ReplacementButton({ placementId, variant = 'secondary' }: { placementId: number; variant?: Variant }) {
  const router = useRouter()
  // Opened from here, not from a link in the answer: making the job also closes
  // the tutor's notice, so the card holding that link may already be gone.
  const { state, form } = useKeptForm(async (prev: ReplacementState, data: FormData) => {
    const result = await findReplacement(prev, data)
    if (result.jobId) router.push(`/dashboard/jobs/${result.jobId}`)
    return result
  }, {} as ReplacementState)
  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="placementId" value={placementId} />
      <Button variant={variant} pendingLabel="Making the job…">Find a replacement</Button>
      <FormMessage state={state} />
    </form>
  )
}
