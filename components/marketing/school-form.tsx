'use client'

import { saveSchool } from '@/app/(dash)/dashboard/marketing/actions'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { inputClass } from '@/components/ui/styles'
import { DEFAULT_AREAS } from '@/lib/candidates/options'
import { FEE_BANDS } from '@/lib/marketing/options'
import type { School } from '@/lib/marketing/types'

export function SchoolForm({ school: s }: { school?: School }) {
  const { state, form } = useKeptForm(saveSchool, {})
  const subCities = s?.subCity && !DEFAULT_AREAS.includes(s.subCity) ? [s.subCity, ...DEFAULT_AREAS] : DEFAULT_AREAS

  return (
    <form {...form} className="space-y-4">
      {s && <input type="hidden" name="schoolId" value={s.id} />}
      <Field label="School name"><TextInput name="name" defaultValue={s?.name} required minLength={2} maxLength={120} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sub-city">
          <select name="subCity" defaultValue={s?.subCity ?? ''} className={`mt-1 ${inputClass}`}>
            <option value="">Not known</option>
            {subCities.map((a) => <option key={a}>{a}</option>)}
          </select>
        </Field>
        <Field label="Area or landmark" hint="This is sent to the worker."><TextInput name="area" defaultValue={s?.area ?? ''} maxLength={120} /></Field>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold">Priority (5 is best)</legend>
        <div className="mt-1 grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="chip tabular-nums">
              <input type="radio" name="priority" value={n} defaultChecked={(s?.priority ?? 3) === n} className="sr-only" />{n}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Why this priority"><TextInput name="priorityReason" defaultValue={s?.priorityReason ?? ''} maxLength={300} /></Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fees">
          <select name="feeBand" defaultValue={s?.feeBand ?? 'unknown'} className={`mt-1 ${inputClass}`}>
            {FEE_BANDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
        </Field>
        <Field label="Fee details"><TextInput name="feeNote" defaultValue={s?.feeNote ?? ''} maxLength={300} /></Field>
        <Field label="Grades"><TextInput name="levels" defaultValue={s?.levels ?? ''} maxLength={120} placeholder="KG, 1-8" /></Field>
        <Field label="Curriculum"><TextInput name="curriculum" defaultValue={s?.curriculum ?? ''} maxLength={120} /></Field>
        <Field label="Phone"><TextInput name="phone" type="tel" defaultValue={s?.phone ?? ''} maxLength={120} /></Field>
        <Field label="Website"><TextInput name="website" type="url" defaultValue={s?.website ?? ''} maxLength={300} placeholder="https://" /></Field>
        <Field label="Map pin: latitude"><TextInput name="lat" inputMode="decimal" defaultValue={s?.lat ?? ''} placeholder="9.0108" /></Field>
        <Field label="Map pin: longitude"><TextInput name="lng" inputMode="decimal" defaultValue={s?.lng ?? ''} placeholder="38.7613" /></Field>
      </div>
      <Field label="Your notes"><textarea name="notes" rows={3} maxLength={1000} defaultValue={s?.notes ?? ''} className={`mt-1 ${inputClass}`} /></Field>

      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        {/* An unticked box sends nothing, so the 0 goes first. */}
        <input type="hidden" name="active" value="0" />
        <input type="checkbox" name="active" value="1" defaultChecked={s?.active ?? true} />
        Use this school for flyers
      </label>

      <FormMessage state={state} />
      <Button variant="next" size="lg" pendingLabel="Saving…" className="w-full sm:w-auto">Save school</Button>
    </form>
  )
}
