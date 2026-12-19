'use client'

import { ALL_SUBJECTS, DEFAULT_AREAS, DEFAULT_SUBJECTS } from '@/lib/candidates/options'
import { Field, TextInput } from '@/components/ui/field'
import { inputClass } from '@/components/ui/styles'
import type { Lead } from '@/lib/leads/types'

/**
 * The things a job needs, one field each. The call form, the edit form and
 * "Make the job" all draw from here, so a field is the same thing everywhere.
 */

const GRADES = ['KG', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`), 'University']

export type Facts = Partial<Pick<Lead, 'parentName' | 'grade' | 'subject' | 'area' | 'daysPerWeek' | 'hoursPerDay' | 'budgetCents' | 'budgetPeriod'>>
type Props = { facts?: Facts; required?: boolean }

export function ParentNameField({ facts, required }: Props) {
  return (
    <Field label="Parent's name">
      <TextInput name="parentName" defaultValue={facts?.parentName ?? ''} maxLength={120} autoComplete="off" required={required} />
    </Field>
  )
}

export function GradeField({ facts, required }: Props) {
  return (
    <Field label="Grade">
      <TextInput name="grade" list="lead-grades" defaultValue={facts?.grade ?? ''} maxLength={40} placeholder="Grade 5" autoComplete="off" required={required} />
      <datalist id="lead-grades">{GRADES.map((g) => <option key={g} value={g} />)}</datalist>
    </Field>
  )
}

export function SubjectField({ facts, required }: Props) {
  const known = [ALL_SUBJECTS, ...DEFAULT_SUBJECTS]
  const current = facts?.subject
  return (
    <Field label="Subject">
      <select name="subject" defaultValue={current ?? ''} required={required} className={`mt-1 ${inputClass}`}>
        <option value="">Not said yet</option>
        {known.map((s) => <option key={s} value={s}>{s}</option>)}
        {current && !known.includes(current) && <option value={current}>{current}</option>}
      </select>
    </Field>
  )
}

/** The list tutors choose from, so the job made from this call finds them. */
export function AreaField({ facts, required }: Props) {
  const current = facts?.area
  const areas = current && !DEFAULT_AREAS.includes(current) ? [current, ...DEFAULT_AREAS] : DEFAULT_AREAS
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Area</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {areas.map((a) => (
          <label key={a} className="chip">
            <input type="radio" name="area" value={a} defaultChecked={a === current} required={required} className="sr-only" />
            {a}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function DaysField({ facts, required }: Props) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Days per week</legend>
      <div className="mt-1 grid grid-cols-7 gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <label key={n} className="chip !px-0 tabular-nums">
            <input type="radio" name="daysPerWeek" value={n} defaultChecked={facts?.daysPerWeek === n} required={required} className="sr-only" />
            {n}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function HoursField({ facts, required }: Props) {
  const current = facts?.hoursPerDay
  const usual = [1, 1.5, 2, 2.5, 3, 4]
  const hours = current && !usual.includes(current) ? [...usual, current].sort((a, b) => a - b) : usual
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Hours per day</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {hours.map((n) => (
          <label key={n} className="chip tabular-nums">
            <input type="radio" name="hoursPerDay" value={n} defaultChecked={current === n} required={required} className="sr-only" />
            {n}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export const PAY_PERIODS = [
  { value: 'per_hour', label: 'Per hour' },
  { value: 'per_month', label: 'Per month' },
] as const

/** Asked by the hour first, which is how families here agree a price. */
export function BudgetField({ facts, required }: Props) {
  const period = facts?.budgetCents ? facts.budgetPeriod : 'per_hour'
  return (
    <div className="space-y-2">
      <Field label="What will they pay? (ETB)">
        <TextInput
          name="budget" inputMode="numeric" autoComplete="off" placeholder="400" required={required}
          defaultValue={facts?.budgetCents ? String(facts.budgetCents / 100) : ''}
          // "4,500" is how people write it. The comma is not worth an error.
          onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^\d.]/g, '') }}
        />
      </Field>
      <fieldset>
        <legend className="sr-only">Is that per hour or per month?</legend>
        <div className="flex flex-wrap gap-2">
          {PAY_PERIODS.map((p) => (
            <label key={p.value} className="chip">
              <input type="radio" name="budgetPeriod" value={p.value} defaultChecked={period === p.value} className="sr-only" />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
