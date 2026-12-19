'use client'

import { ALL_SUBJECTS, DEFAULT_AREAS, DEFAULT_SUBJECTS } from '@/lib/candidates/options'
import { Field, TextInput } from '@/components/ui/field'
import { inputClass } from '@/components/ui/styles'
import type { Lead } from '@/lib/leads/types'

/**
 * The six things a job needs, one field each. The call form, the edit form and
 * "Make the job" all draw from here, so a field is the same thing everywhere.
 */

const GRADES = ['KG', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`), 'University']

export type Facts = Partial<Pick<Lead, 'parentName' | 'grade' | 'subject' | 'area' | 'daysPerWeek' | 'budgetCents'>>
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

export function BudgetField({ facts, required }: Props) {
  return (
    <Field label="Pays per month (ETB)">
      <TextInput
        name="budget" inputMode="numeric" autoComplete="off" placeholder="4500" required={required}
        defaultValue={facts?.budgetCents ? String(facts.budgetCents / 100) : ''}
        // "4,500" is how people write it. The comma is not worth an error.
        onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^\d.]/g, '') }}
      />
    </Field>
  )
}
