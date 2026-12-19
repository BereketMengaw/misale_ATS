'use client'

import { updateParent } from '@/app/(dash)/dashboard/leads/actions'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'

/** Corrects a parent. Messages still waiting to be sent follow the new number. */
export function ParentForm({ clientId, name, phone, area }: {
  clientId: number; name: string; phone: string | null; area?: string | null
}) {
  const { state, form } = useKeptForm(updateParent, {})
  return (
    <form {...form} className="space-y-3">
      <input type="hidden" name="clientId" value={clientId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Parent's name"><TextInput name="fullName" defaultValue={name} required minLength={2} maxLength={120} /></Field>
        <Field label="Phone"><TextInput name="phone" type="tel" inputMode="tel" defaultValue={phone ?? ''} /></Field>
        {area !== undefined && <Field label="Area"><TextInput name="area" defaultValue={area ?? ''} maxLength={80} /></Field>}
      </div>
      <FormMessage state={state} />
      <Button variant="primary" pendingLabel="Saving…">Save parent</Button>
    </form>
  )
}
