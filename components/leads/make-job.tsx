'use client'

import { leadToJob, updateLead } from '@/app/(dash)/dashboard/leads/actions'
import { Icon } from '@/components/icon'
import { Button } from '@/components/ui/button'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import type { ActionState } from '@/components/ui/action-form'
import type { Lead } from '@/lib/leads/types'
import { AreaField, BudgetField, DaysField, GradeField, HoursField, ParentNameField, SubjectField } from './fact-fields'

/**
 * A few facts make a job. The ones he has are ticked off; the ones he does not
 * are boxes to fill, here, so nothing sends him looking for another form.
 */
export function MakeJob({ lead }: { lead: Lead }) {
  const { state, form } = useKeptForm(async (_prev: ActionState, data: FormData): Promise<ActionState> => {
    // Save what was typed first: if the job cannot be made, the answers are kept.
    if (missing.length > 0) {
      const saved = await updateLead({}, data)
      if (saved.error) return saved
    }
    return leadToJob({}, data)
  }, {})

  const facts = [
    { label: 'Parent', value: lead.parentName, Box: ParentNameField },
    { label: 'Grade', value: lead.grade, Box: GradeField },
    { label: 'Subject', value: lead.subject, Box: SubjectField },
    { label: 'Area', value: lead.area, Box: AreaField },
    { label: 'Days per week', value: lead.daysPerWeek, Box: DaysField },
    { label: 'Hours per day', value: lead.hoursPerDay, Box: HoursField },
    {
      label: 'Pay', Box: BudgetField,
      value: lead.budgetCents
        ? `${(lead.budgetCents / 100).toLocaleString('en-US')} ETB ${lead.budgetPeriod.replace('_', ' ')}` : null,
    },
  ]
  const known = facts.filter((f) => f.value)
  // A monthly price can go out without the hours. An hourly one cannot be billed.
  const optional = (label: string) => label === 'Hours per day' && lead.budgetPeriod !== 'per_hour'
  const missing = facts.filter((f) => !f.value && !(optional(f.label) && lead.budgetCents))

  return (
    <form {...form} className="space-y-4">
      <input type="hidden" name="leadId" value={lead.id} />

      {known.length > 0 && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {known.map((f) => (
            <li key={f.label} className="flex items-center gap-1.5">
              <Icon name="check" size={16} className="text-green-700" />
              <span className="text-neutral-600">{f.label}</span>
              <span className="font-semibold">{f.value}</span>
            </li>
          ))}
        </ul>
      )}

      {missing.length > 0 && (
        <div className="space-y-4 rounded-md bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            Still needed: {missing.map((f) => f.label.toLowerCase()).join(', ')}
          </p>
          {missing.map(({ label, Box }) => <Box key={label} required={!optional(label)} />)}
        </div>
      )}

      <FormMessage state={state} />
      <Button variant="next" size="lg" pendingLabel="Making the job…" className="w-full sm:w-auto">
        {missing.length > 0 ? 'Save and make the job' : 'Make the job'}
      </Button>
      <p className="text-xs text-neutral-600">
        This adds the parent and writes a draft post. Nobody sees it until you approve and publish it.
      </p>
    </form>
  )
}
