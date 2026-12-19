'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createLead, lookUpParent, updateLead } from '@/app/(dash)/dashboard/leads/actions'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { inputClass } from '@/components/ui/styles'
import { LEAD_SOURCES, type KnownParent, type Lead, type LeadSource } from '@/lib/leads/types'
import { AreaField, BudgetField, DaysField, GradeField, ParentNameField, SubjectField } from './fact-fields'
import { KnownParentNote } from './known-parent'
import { SchoolPicker, type SchoolChoice } from './school-picker'

export type CampaignChoice = { id: number; name: string; active: boolean }

/**
 * Filled in while a parent is talking. The phone comes first and is the only
 * thing needed, because a call can drop before anything else is said.
 */
export function LeadForm({ schools, campaigns, lead }: {
  schools: SchoolChoice[]; campaigns: CampaignChoice[]; lead?: Lead
}) {
  const { state, form } = useKeptForm(lead ? updateLead : createLead, {})
  const [source, setSource] = useState<LeadSource>(lead?.source ?? 'flyer')
  const [phone, setPhone] = useState(lead?.phone ?? '')
  const [known, setKnown] = useState<KnownParent | null>(null)
  const router = useRouter()

  // Once the number is whole and he has stopped typing. An old answer is dropped.
  const digits = phone.replace(/\D/g, '')
  useEffect(() => {
    setKnown(null)
    if (lead || digits.length < 9) return
    let current = true
    const timer = setTimeout(async () => {
      const data = new FormData()
      data.set('phone', digits)
      // Only a hint: if it fails, the call form must go on working.
      const found = await lookUpParent({}, data).catch(() => null)
      if (current) setKnown(found?.parent ?? null)
    }, 400)
    return () => { current = false; clearTimeout(timer) }
  }, [digits, lead])

  // The action does not say which lead it made, so the next page finds it by phone.
  useEffect(() => {
    if (!lead && state.ok) router.replace(`/dashboard/leads/new?saved=${encodeURIComponent(phone)}`)
    // Only when an answer comes back, not on every key in the phone box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  // A flyer lead with no campaign counts for no campaign, so start from the one running.
  const startCampaign = lead ? lead.campaignId : campaigns.find((c) => c.active)?.id

  return (
    <form {...form} className="space-y-5">
      {lead && <input type="hidden" name="leadId" value={lead.id} />}

      <Field label="Phone">
        <input
          name="phone" type="tel" inputMode="tel" autoComplete="off" required autoFocus={!lead}
          value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0911 23 45 67"
          className={lead ? `mt-1 ${inputClass}` : 'mt-1 h-16 w-full rounded-md border-2 border-ink bg-white px-4 text-2xl font-semibold tabular-nums placeholder:font-normal placeholder:text-neutral-400 focus:outline-none focus:ring-4 focus:ring-ink/20'}
        />
      </Field>

      {known && <KnownParentNote parent={known} />}

      <fieldset>
        <legend className="text-sm font-semibold">Where did they see us?</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {LEAD_SOURCES.map((s) => (
            <label key={s.value} className="chip">
              <input
                type="radio" name="source" value={s.value} checked={source === s.value}
                onChange={() => setSource(s.value)} className="sr-only"
              />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>

      {source === 'flyer' ? (
        <>
          <SchoolPicker schools={schools} initialId={lead?.schoolId} label="Which school gave the flyer?" />
          {campaigns.length > 0 && (
            <Field label="Flyer campaign">
              <select name="campaignId" defaultValue={startCampaign ?? ''} className={`mt-1 ${inputClass}`}>
                <option value="">Not sure</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (finished)'}</option>
                ))}
              </select>
            </Field>
          )}
        </>
      ) : (
        <>
          {/* No flyer, so no school or campaign gets the credit. */}
          <input type="hidden" name="schoolId" value="" />
          <input type="hidden" name="campaignId" value="" />
        </>
      )}

      <div className="space-y-4 border-t border-neutral-200 pt-5">
        {!lead && <p className="text-sm text-neutral-600">Fill in what they tell you. You can add the rest later.</p>}
        <ParentNameField facts={lead} />
        <div className="grid grid-cols-2 gap-3">
          <GradeField facts={lead} />
          <SubjectField facts={lead} />
        </div>
        <AreaField facts={lead} />
        <DaysField facts={lead} />
        <BudgetField facts={lead} />
        <Field label="Notes" hint="Only you see these. They are never put in a job post.">
          <textarea name="notes" rows={3} maxLength={1000} defaultValue={lead?.notes ?? ''} className={`mt-1 ${inputClass}`} />
        </Field>
      </div>

      <FormMessage state={state} />
      {lead ? (
        <Button variant="secondary" pendingLabel="Saving…">Save changes</Button>
      ) : (
        <div className="sticky-bar -mx-4 border-t border-neutral-200 bg-paper px-4 py-3 sm:mx-0 sm:px-0">
          <Button variant="next" size="lg" pendingLabel="Saving…" className="w-full">Save the lead</Button>
        </div>
      )}
    </form>
  )
}
