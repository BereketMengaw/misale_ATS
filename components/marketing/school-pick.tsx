'use client'

import Link from '@/components/link'
import { useState } from 'react'
import { assignSchools } from '@/app/(dash)/dashboard/marketing/actions'
import type { ActionState } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { buttonClass, inputClass } from '@/components/ui/styles'
import { Priority, SchoolFacts, useSchoolFilter, type SchoolLine } from './school-filter'

const STEP = 40

/**
 * Tick schools, choose who and when, one tap. The bar at the bottom always says
 * what the tap will cost, and ticks survive a change of filter.
 */
export function SchoolPick({ campaignId, flyers, payCents, schools, workers, today }: {
  campaignId: number; flyers: number; payCents: number
  schools: SchoolLine[]; workers: { id: number; name: string; linked: boolean }[]; today: string
}) {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set())
  const [limit, setLimit] = useState(STEP)
  const { shown, controls, filtered, clear } = useSchoolFilter(schools)

  const { state, form, pending } = useKeptForm(async (prev: ActionState, data: FormData) => {
    const result = await assignSchools(prev, data)
    if (result.ok) setPicked(new Set())
    return result
  }, {})

  const toggle = (ids: number[], on: boolean) =>
    setPicked((was) => {
      const now = new Set(was)
      for (const id of ids) on ? now.add(id) : now.delete(id)
      return now
    })

  // A school assigned in another tab leaves the list; its tick must go with it.
  const chosen = schools.filter((s) => picked.has(s.id))
  const visible = shown.slice(0, limit)
  const allTicked = visible.length > 0 && visible.every((s) => picked.has(s.id))
  const n = chosen.length

  return (
    <form {...form} className="space-y-4">
      <input type="hidden" name="campaignId" value={campaignId} />
      {chosen.map((s) => <input key={s.id} type="hidden" name="schoolIds" value={s.id} />)}

      {state.ok && (
        <div className="space-y-3 rounded-xl bg-green-50 p-4">
          <p role="status" className="font-semibold text-green-800">{state.ok} Nothing is sent yet.</p>
          <Link href={`/dashboard/marketing/${campaignId}`} className={buttonClass(n === 0 ? 'next' : 'secondary', 'md')}>
            Go and send the work
          </Link>
        </div>
      )}

      {controls}

      <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
        <p className="text-neutral-600">{shown.length} school{shown.length === 1 ? '' : 's'}, best first</p>
        {visible.length > 0 && (
          <button type="button" onClick={() => toggle(visible.map((s) => s.id), !allTicked)} className={buttonClass('ghost', 'sm')}>
            {allTicked ? `Untick these ${visible.length}` : `Tick these ${visible.length}`}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-field bg-white p-6 text-center text-sm text-neutral-600">
          <p>{filtered ? 'No school matches these filters.' : 'Every school already has a worker in this campaign.'}</p>
          {filtered && <button type="button" onClick={clear} className={buttonClass('secondary', 'sm') + ' mt-3'}>Clear the filters</button>}
        </div>
      ) : (
        <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
          {visible.map((s) => (
            <li key={s.id}>
              <label className="flex cursor-pointer items-start gap-3 p-4 has-[:checked]:bg-neutral-100">
                <input type="checkbox" checked={picked.has(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} className="mt-0.5" />
                <span className="min-w-0 grow">
                  <span className="block font-semibold">{s.name}</span>
                  <SchoolFacts school={s} />
                  {!s.pinned && !s.area && <span className="block text-sm font-semibold text-amber-800">No address. The worker may not find it.</span>}
                </span>
                <Priority value={s.priority} />
              </label>
            </li>
          ))}
        </ul>
      )}
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit(limit + STEP)} className={`${buttonClass('secondary')} w-full`}>
          Show {Math.min(STEP, shown.length - limit)} more
        </button>
      )}

      <div className="sticky-bar mb-2 rounded-xl border border-ink bg-white p-3 shadow-lg sm:p-4">
        <FormMessage state={{ error: state.error }} className="mb-2" />
        <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_auto] sm:gap-3">
          <Field label="Worker">
            <select name="workerId" required defaultValue={workers.length === 1 ? workers[0].id : ''} className={`mt-1 ${inputClass}`}>
              <option value="" disabled>Choose</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name}{w.linked ? '' : ' (link not opened)'}</option>)}
            </select>
          </Field>
          <Field label="Day">
            <input type="date" name="plannedOn" defaultValue={today} min={today} required className={`mt-1 ${inputClass}`} />
          </Field>
          <div className="col-span-2 sm:col-span-1">
            {n === 0 && !pending ? (
              <p className="flex min-h-11 items-center justify-center rounded-md bg-neutral-100 px-5 text-sm font-semibold text-neutral-600">
                Tick schools first
              </p>
            ) : (
              <Button variant="next" pendingLabel="Saving…" className="w-full">Give {n} school{n === 1 ? '' : 's'}</Button>
            )}
          </div>
        </div>
        {n > 0 && (
          <p className="mt-2 text-sm text-neutral-600">
            {(n * flyers).toLocaleString('en-US')} flyers · {((n * payCents) / 100).toLocaleString('en-US')} ETB to pay when the photos are approved
          </p>
        )}
      </div>
    </form>
  )
}
