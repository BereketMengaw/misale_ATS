'use client'

import { useState } from 'react'
import { addTask } from '@/app/(dash)/dashboard/plan/actions'
import type { ActionState } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { inputClass } from '@/components/ui/styles'
import { TASK_KINDS } from '@/lib/plan/types'

/** The day and kind stay put after adding, because a week is planned several tasks at a time. */
export function TaskForm({ day }: { day: string }) {
  const [added, setAdded] = useState(0)
  const { state, form } = useKeptForm(async (prev: ActionState, data: FormData) => {
    const result = await addTask(prev, data)
    if (result.ok) setAdded((n) => n + 1)
    return result
  }, {})

  return (
    <form {...form} className="space-y-3">
      <div key={added}>
        <Field label="What will you do?">
          <TextInput name="title" required minLength={2} maxLength={200} autoComplete="off" autoFocus={added > 0} placeholder="Print 2,000 flyers" />
        </Field>
      </div>
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Day"><TextInput type="date" name="dueOn" defaultValue={day} required /></Field>
        <Field label="Kind">
          <select name="kind" defaultValue="marketing" className={`mt-1 ${inputClass}`}>
            {TASK_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </Field>
        <Button variant="primary" pendingLabel="Adding…" className="col-span-2 sm:col-span-1">Add task</Button>
      </div>
      <FormMessage state={state} />
    </form>
  )
}
