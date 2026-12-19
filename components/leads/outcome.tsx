'use client'

import { useState } from 'react'
import { setLeadStatus } from '@/app/(dash)/dashboard/leads/actions'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { inputClass } from '@/components/ui/styles'
import { LOST_REASONS } from '@/lib/leads/types'
import { addDays } from '@/lib/plan/week'

/** Ring again on another day. The three usual days are one tap each. */
export function CallBackForm({ leadId, today, current }: { leadId: number; today: string; current: string | null }) {
  const { state, form } = useKeptForm(setLeadStatus, {})
  const [day, setDay] = useState(current && current > today ? current : addDays(today, 1))
  const quick = [['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]] as const

  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <input type="hidden" name="status" value="call_back" />
      <div className="flex flex-wrap gap-2">
        {quick.map(([label, n]) => (
          <button
            key={n} type="button" aria-pressed={day === addDays(today, n)} onClick={() => setDay(addDays(today, n))}
            className={`chip ${day === addDays(today, n) ? '!border-brand !bg-brand !text-white' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>
      <Field label="Day to call">
        <input type="date" name="callBackOn" min={today} value={day} required onChange={(e) => setDay(e.target.value)} className={`mt-1 ${inputClass}`} />
      </Field>
      <FormMessage state={state} />
      <Button variant="primary" pendingLabel="Saving…">Call back that day</Button>
    </form>
  )
}

/** They will not be a client. A reason is one tap, and can be skipped. */
export function LostForm({ leadId }: { leadId: number }) {
  const { state, form } = useKeptForm(setLeadStatus, {})
  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <input type="hidden" name="status" value="lost" />
      <fieldset>
        <legend className="text-sm font-semibold">Why?</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {LOST_REASONS.map((r) => (
            <label key={r} className="chip">
              <input type="radio" name="lostReason" value={r} className="sr-only" />
              {r}
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <Button variant="primary" pendingLabel="Saving…">Mark as lost</Button>
    </form>
  )
}
