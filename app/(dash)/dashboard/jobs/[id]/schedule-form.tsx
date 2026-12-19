'use client'

import { setSchedule, type ScheduleState } from '../actions'
import { useKeptForm } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/styles'
import { DAYS } from '@/lib/candidates/options'

/** A note of what was agreed. Nothing is scheduled and nothing is sent. */
export function ScheduleForm({
  placementId,
  current,
  startsOn,
  endsOn,
}: {
  placementId: number
  current: { days?: string[]; time?: string; hours?: number } | null
  startsOn: string | null
  endsOn: string | null
}) {
  const { state, form } = useKeptForm(setSchedule, {} as ScheduleState)
  const chosen = new Set(current?.days ?? [])

  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="id" value={placementId} />

      <div>
        <span className="text-sm font-semibold">Days</span>
        <div className="mt-1 flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <label key={d.value} className="chip">
              <input type="checkbox" name="days" className="sr-only" value={d.value} defaultChecked={chosen.has(d.value)} />
              {d.label}
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block">
          <span className="text-sm font-semibold">Time</span>
          <input name="time" type="time" defaultValue={current?.time ?? '17:00'} className={`mt-1 ${inputClass}`} required />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Hours</span>
          <input name="hours" type="number" step="0.5" min={0.5} max={12} defaultValue={current?.hours ?? 2} className={`mt-1 ${inputClass}`} required />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">From</span>
          <input name="startsOn" type="date" defaultValue={startsOn ?? ''} className={`mt-1 ${inputClass}`} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Until</span>
          <input name="endsOn" type="date" defaultValue={endsOn ?? ''} className={`mt-1 ${inputClass}`} />
        </label>
      </div>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}

      <Button variant="primary" pendingLabel="Saving…">
        Save schedule
      </Button>
    </form>
  )
}
