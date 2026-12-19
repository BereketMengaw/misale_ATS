'use client'

import { markWorkerPaid } from '@/app/(dash)/dashboard/marketing/actions'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { FormMessage, useKeptForm } from '@/components/ui/form'

/**
 * Recorded after the money is sent, never instead of it. The amount goes along,
 * so a photo approved since the page opened is not settled by mistake.
 */
export function PayForm({ workerId, name, owedCents, owed, next }: {
  workerId: number; name: string; owedCents: number; owed: string; next: boolean
}) {
  const { state, form } = useKeptForm(markWorkerPaid, {})
  return (
    <form {...form} className="space-y-3">
      {owedCents > 0 && (
        <>
          <input type="hidden" name="workerId" value={workerId} />
          <input type="hidden" name="expectedCents" value={owedCents} />
          <p className="text-sm">1. Send {owed} to {name}.<br />2. Then record it here.</p>
          <Field label="Transfer number (optional)">
            <TextInput name="ref" maxLength={120} autoComplete="off" />
          </Field>
          <Button variant={next ? 'next' : 'primary'} pendingLabel="Saving…" confirm={`Have you sent ${owed} to ${name}? This marks it as paid.`}>
            I sent {owed}
          </Button>
        </>
      )}
      <FormMessage state={state} />
    </form>
  )
}
