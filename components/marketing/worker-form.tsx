'use client'

import { useState } from 'react'
import { addWorker } from '@/app/(dash)/dashboard/marketing/actions'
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
