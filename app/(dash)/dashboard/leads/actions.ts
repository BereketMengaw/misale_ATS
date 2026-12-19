'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type { ActionState } from '@/components/ui/action-form'
import type { CreatedState } from '@/lib/action-state'
import { currentOperator, NOT_OPERATOR } from '@/lib/auth/operator'
import { day, firstProblem, id, optionalId, present, text } from '@/lib/forms'
import { normalizeFormData } from '@/lib/jobs/fields'
import { leadPhone, MOST_PER_HOUR_ETB } from '@/lib/leads/to-job'
import type { KnownParent } from '@/lib/leads/types'
import { toCents } from '@/lib/money/commission'
import { supabaseAdmin } from '@/lib/supabase/admin'

/** Parents who rang. Every action checks who is asking before it does anything. */

function refresh(): void {
  revalidatePath('/dashboard/leads', 'layout')
  // Cost per lead, and the calls on Today.
  revalidatePath('/dashboard/marketing', 'layout')
  revalidatePath('/dashboard')
}

const BAD_PHONE = 'Use an Ethiopian number, like 0911234567.'

const phone = z
  .string({ required_error: BAD_PHONE, invalid_type_error: BAD_PHONE })
  .transform((v, ctx) => {
    const ok = leadPhone(v)
    if (!ok) ctx.addIssue({ code: 'custom', message: BAD_PHONE })
    return ok ?? ''
  })

// The limits are the job form's, so a lead can never hold what a job would refuse.
const leadSchema = z.object({
  parentName: text(120),
  phone,
  area: text(80),
  grade: text(40),
  subject: text(80),
  daysPerWeek: z.coerce.number().int().min(1, 'From 1 to 7').max(7, 'From 1 to 7').nullable().optional(),
  hoursPerDay: z.coerce.number().positive('More than 0').max(12, 'At most 12').nullable().optional(),
  budgetPeriod: z.enum(['per_hour', 'per_session', 'per_month']).optional(),
  /** ETB, as typed. */
  budget: z
    .string()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, 'Use an amount in ETB, like 4500')
    .refine((v) => Number(v) > 0, 'More than 0')
    .nullable().optional(),
  source: z.enum(['flyer', 'website', 'referral', 'telegram', 'other']).optional(),
  schoolId: optionalId,
  campaignId: optionalId,
  notes: text(1000),
})

function toRow(v: Partial<z.output<typeof leadSchema>>) {
  return present({
    parent_name: v.parentName,
    phone: v.phone,
    area: v.area,
    grade: v.grade,
    subject: v.subject,
    days_per_week: v.daysPerWeek,
    hours_per_day: v.hoursPerDay,
    budget_period: v.budgetPeriod,
    budget_cents: v.budget ? toCents(Number(v.budget)) : v.budget,
    source: v.source,
    school_id: v.schoolId,
    campaign_id: v.campaignId,
    notes: v.notes,
  })
}

/** "4500 per hour" is a month's pay with the wrong button, and it would be billed. */
function payProblem(v: { budget?: string | null; budgetPeriod?: string }): string | null {
  return v.budgetPeriod === 'per_hour' && Number(v.budget ?? 0) > MOST_PER_HOUR_ETB
    ? `${Number(v.budget).toLocaleString('en-US')} ETB is too much for one hour. Is it per month?`
    : null
}

/** Only the phone is required: a call can end before the rest is said. `id` is the new lead. */
export async function createLead(_prev: ActionState, formData: FormData): Promise<CreatedState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = leadSchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const problem = payProblem(parsed.data)
  if (problem) return { error: problem }

  const { data, error } = await supabaseAdmin()
    .from('leads').insert(toRow(parsed.data)).select('id').single()
  if (error?.code === '23503') return { error: 'That school or campaign was not found.' }
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Lead saved.', id: data.id }
}

/** Changes only the fields on the form. */
export async function updateLead(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = leadSchema.partial().extend({ leadId: id }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const problem = payProblem(parsed.data)
  if (problem) return { error: problem }

  const row = toRow(parsed.data)
  if (Object.keys(row).length === 0) return { error: 'Nothing to change.' }

  const { data, error } = await supabaseAdmin()
    .from('leads').update(row).eq('id', parsed.data.leadId).select('id').maybeSingle()
  if (error?.code === '23503') return { error: 'That school or campaign was not found.' }
  if (error) return { error: error.message }
  if (!data) return { error: 'That lead was not found.' }

  refresh()
  return { ok: 'Saved.' }
}

const statusSchema = z
  .object({
    leadId: id,
    status: z.enum(['new', 'call_back', 'won', 'lost'], { message: 'Pick a status' }),
    callBackOn: day.nullable().optional(),
    lostReason: text(200),
  })
  .refine((v) => v.status !== 'call_back' || v.callBackOn, {
    path: ['callBackOn'], message: 'Pick the day to call back',
  })

export async function setLeadStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = statusSchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const db = supabaseAdmin()
  let q = db
    .from('leads')
    .update({
      status: v.status,
      call_back_on: v.status === 'call_back' ? v.callBackOn : null,
      lost_reason: v.status === 'lost' ? v.lostReason ?? null : null,
    })
    .eq('id', v.leadId)
  // A family with a job is won or lost. It cannot go back to being a new call.
  if (v.status === 'new' || v.status === 'call_back') q = q.is('job_post_id', null)

  const { data, error } = await q.select('id').maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'That lead was not found, or it already has a job.' }

  refresh()
  return { ok: 'Saved.' }
}

export async function leadToJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  const parsed = z.object({ leadId: id }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const { makeJobFromLead } = await import('@/lib/leads/service')
  const result = await makeJobFromLead(parsed.data.leadId, operator)
  if (!result.ok) return { error: result.error }

  refresh()
  revalidatePath('/dashboard/jobs')
  return { ok: result.created ? 'Job made. Read the post, then approve it.' : 'This lead already has its job.' }
}

export type ParentLookup = ActionState & { parent?: KnownParent | null }

/** For the form, while he is typing the number. Reads only. */
export async function lookUpParent(_prev: ParentLookup, formData: FormData): Promise<ParentLookup> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const { findParentByPhone } = await import('@/lib/leads/service')
  return { parent: await findParentByPhone(String(formData.get('phone') ?? '')) }
}

/** Correct a parent. Only the fields on the form change. */
export async function updateParent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z
    .object({
      clientId: id,
      fullName: z
        .string({ invalid_type_error: 'Write a name' }).trim().min(2, 'Too short').max(120).optional(),
      phone: phone.nullable().optional(),
      area: text(80),
    })
    .safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const row = present({ full_name: v.fullName, phone: v.phone, area: v.area })
  if (Object.keys(row).length === 0) return { error: 'Nothing to change.' }

  const db = supabaseAdmin()
  const { data, error } = await db
    .from('clients').update(row).eq('id', v.clientId).select('full_name, phone').maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'That parent was not found.' }

  // Messages already waiting carry their own copy of the number. Left alone,
  // the family's bill would still go to the wrong person.
  const { error: waitingError } = await db
    .from('outbox')
    .update({ recipient: data.full_name, phone: data.phone })
    .eq('client_id', v.clientId).eq('status', 'pending')

  revalidatePath('/dashboard', 'layout')
  if (waitingError) return { error: 'Saved, but messages in To send still have the old details. Save again.' }
  return { ok: 'Saved.' }
}

/**
 * Disconnect a parent's Telegram, when they change phones or the wrong person
 * opened the link. Their messages go to "To send" again. The old link stops
 * working, and the job page shows a new one.
 */
export async function unlinkParent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ clientId: id }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const { data, error } = await supabaseAdmin()
    .from('clients')
    .update({ telegram_id: null, connect_token: null })
    .eq('id', parsed.data.clientId)
    .select('id')
  if (error) return { error: error.message }
  if (!data.length) return { error: 'That parent was not found.' }

  revalidatePath('/dashboard', 'layout')
  return { ok: 'Unlinked. Send them the new link to connect again.' }
}
