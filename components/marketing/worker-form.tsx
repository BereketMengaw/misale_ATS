'use client'

import { useState } from 'react'
import { addWorker, updateWorker } from '@/app/(dash)/dashboard/marketing/actions'
import type { ActionState } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'

export function WorkerForm({ next = false }: { next?: boolean }) {
  // Counts the workers added, so the boxes empty for the next one.
  const [added, setAdded] = useState(0)
  const { state, form } = useKeptForm(async (prev: ActionState, data: FormData) => {
    const result = await addWorker(prev, data)
    if (result.ok) setAdded((n) => n + 1)
    return result
  }, {})

  return (
    <form {...form} className="space-y-4">
      <div key={added} className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name"><TextInput name="fullName" required minLength={2} maxLength={120} autoComplete="off" /></Field>
        <Field label="Phone"><TextInput name="phone" type="tel" inputMode="tel" placeholder="0911 23 45 67" autoComplete="off" /></Field>
      </div>
      <FormMessage state={state} />
      <Button variant={next ? 'next' : 'primary'} pendingLabel="Adding…">Add worker</Button>
    </form>
  )
}

/** Changes a name or number, or stops the work. Stopping keeps their photos and pay. */
export function EditWorkerForm({ worker: w }: { worker: { id: number; fullName: string; phone: string | null; active: boolean } }) {
  const { state, form } = useKeptForm(updateWorker, {} as ActionState)
  return (
    <details className="mt-3 border-t border-neutral-200 pt-1">
      <summary className="flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">Change {w.fullName}</summary>
      <form {...form} className="space-y-3 pt-2">
        <input type="hidden" name="workerId" value={w.id} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name"><TextInput name="fullName" defaultValue={w.fullName} required minLength={2} maxLength={120} autoComplete="off" /></Field>
          <Field label="Phone"><TextInput name="phone" type="tel" inputMode="tel" defaultValue={w.phone ?? ''} autoComplete="off" /></Field>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold">Give them work?</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            <label className="chip"><input type="radio" name="active" value="1" defaultChecked={w.active} className="sr-only" />Yes</label>
            <label className="chip"><input type="radio" name="active" value="0" defaultChecked={!w.active} className="sr-only" />No new work</label>
          </div>
        </fieldset>
        <p className="text-sm text-neutral-600">With no new work they can still send photos, and you can still pay them.</p>
        <FormMessage state={state} />
        <Button variant="primary" pendingLabel="Saving…">Save</Button>
      </form>
    </details>
  )
}
