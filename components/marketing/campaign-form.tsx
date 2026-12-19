'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { createCampaign } from '@/app/(dash)/dashboard/marketing/actions'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'

export function CampaignForm({ today, suggestion }: { today: string; suggestion: string }) {
  const { state, form } = useKeptForm(createCampaign, {})
  const router = useRouter()

  // The action does not say which campaign it made; the page finds the newest.
  useEffect(() => {
    if (state.ok) router.replace('/dashboard/marketing/new?made=1')
  }, [state, router])

  return (
    <form {...form} className="space-y-4">
      <Field label="Name"><TextInput name="name" defaultValue={suggestion} required minLength={2} maxLength={120} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="ETB per school">
          <TextInput name="payPerSchool" inputMode="decimal" placeholder="150" required pattern="\d{1,6}(\.\d{1,2})?" title="An amount in ETB, like 150" />
        </Field>
        <Field label="Flyers per school">
          <TextInput name="flyersPerSchool" type="number" inputMode="numeric" min={1} max={10000} defaultValue={100} required />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts"><TextInput name="startsOn" type="date" defaultValue={today} required /></Field>
        <Field label="Ends (optional)"><TextInput name="endsOn" type="date" /></Field>
      </div>
      <FormMessage state={state} />
      <Button variant="next" size="lg" pendingLabel="Saving…" className="w-full sm:w-auto">Save and pick schools</Button>
    </form>
  )
}
