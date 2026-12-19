'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type { ActionState } from '@/components/ui/action-form'
import { notReachedSentence, type CreatedState, type ReachState } from '@/lib/action-state'
import { currentOperator, NOT_OPERATOR } from '@/lib/auth/operator'
import { normalizePhone, phoneProblem } from '@/lib/candidates/phone'
import { day, firstProblem, flag, id, optionalId, present, text } from '@/lib/forms'
import { normalizeFormData } from '@/lib/jobs/fields'
import { REJECT_REASONS, type RejectReason } from '@/lib/marketing/options'
import { formatEtb, toCents } from '@/lib/money/commission'
import { addisToday } from '@/lib/plan/week'
import { supabaseAdmin } from '@/lib/supabase/admin'

/** Flyer campaigns. Every action checks who is asking before it does anything. */

function refresh(): void {
  // The campaign pages sit under this one, and Today counts photos and pay.
  revalidatePath('/dashboard/marketing', 'layout')
  revalidatePath('/dashboard')
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const name = z
  .string({ required_error: 'Write a name', invalid_type_error: 'Write a name' })
  .trim().min(2, 'Too short').max(120)

const campaignSchema = z
  .object({
    name,
    startsOn: day,
    endsOn: day.nullable().optional(),
    flyersPerSchool: z.coerce.number().int('Whole flyers only').min(1).max(10_000).nullable().optional(),
    /** ETB, as typed. */
    payPerSchool: z
      .string({ required_error: 'Say how much', invalid_type_error: 'Say how much' })
      .regex(/^\d{1,6}(\.\d{1,2})?$/, 'Use an amount in ETB, like 150'),
  })
  .refine((v) => !v.endsOn || v.endsOn >= v.startsOn, {
    path: ['endsOn'], message: 'This is before the start',
  })

/** `id` in the result is the new campaign. */
export async function createCampaign(_prev: ActionState, formData: FormData): Promise<CreatedState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = campaignSchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const { data, error } = await supabaseAdmin().from('campaigns').insert({
    name: v.name,
    starts_on: v.startsOn,
    ends_on: v.endsOn ?? null,
    flyers_per_school: v.flyersPerSchool ?? 100,
    pay_per_school_cents: toCents(Number(v.payPerSchool)),
  }).select('id').single()
  if (error) return { error: error.message }

  refresh()
  return { ok: `${v.name} created.`, id: data.id }
}

/** Stops new work. Photos already on their way can still come in and be paid. */
export async function finishCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ campaignId: id }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const db = supabaseAdmin()
  const { data: campaign, error } = await db
    .from('campaigns').select('starts_on, ends_on, status').eq('id', parsed.data.campaignId).maybeSingle()
  if (error) return { error: error.message }
  if (!campaign) return { error: 'That campaign was not found.' }
  if (campaign.status === 'finished') return { ok: 'Already finished.' }

  const today = addisToday()
  const { error: saveError } = await db
    .from('campaigns')
    .update({
      status: 'finished',
      // Finished before it began still has to end on a day the table accepts.
      ends_on: campaign.ends_on ?? (today < campaign.starts_on ? campaign.starts_on : today),
    })
    .eq('id', parsed.data.campaignId)
  if (saveError) return { error: saveError.message }

  refresh()
  return { ok: 'Finished.' }
}

const assignSchema = z.object({
  campaignId: id,
  workerId: id,
  plannedOn: day,
  schoolIds: z.array(id).min(1, 'Pick at least one school').max(500),
})

export async function assignSchools(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = assignSchema.safeParse({
    ...normalizeFormData(formData),
    schoolIds: [...new Set(formData.getAll('schoolIds').map(String))],
  })
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const db = supabaseAdmin()
  const [{ data: campaign }, { data: worker }] = await Promise.all([
    db.from('campaigns').select('status').eq('id', v.campaignId).maybeSingle(),
    db.from('flyer_workers').select('active').eq('id', v.workerId).maybeSingle(),
  ])
  if (!campaign) return { error: 'That campaign was not found.' }
  if (campaign.status !== 'active') return { error: 'This campaign is finished.' }
  if (!worker?.active) return { error: 'Pick an active worker.' }

  const { data, error } = await db.rpc('assign_flyer_schools', {
    p_campaign_id: v.campaignId,
    p_worker_id: v.workerId,
    p_planned_on: v.plannedOn,
    p_school_ids: v.schoolIds,
  })
  if (error) return { error: error.message }

  const added = Number(data)
  const skipped = v.schoolIds.length - added
  refresh()
  if (added === 0) return { error: 'None added. These schools are already assigned or not active.' }
  return {
    ok: `${plural(added, 'school')} assigned.${skipped > 0 ? ` ${skipped} skipped: already assigned or not active.` : ''}`,
  }
}

export async function sendWork(_prev: ActionState, formData: FormData): Promise<ReachState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ campaignId: id, workerId: id }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const { sendPlannedWork } = await import('@/lib/marketing/send')
  const { sent, failed, error, workerName = 'The worker', reason } =
    await sendPlannedWork(parsed.data.campaignId, parsed.data.workerId)

  refresh()
  if (error) return { error }
  if (reason) {
    const notReached = [{ name: workerName, reason }]
    return {
      error: `${sent > 0 ? `${plural(sent, 'school')} sent, then it stopped. ` : ''}${notReachedSentence(notReached)} ${plural(failed, 'school')} not sent. Tap Send work again later.`,
      reached: sent > 0 ? [workerName] : [], notReached,
    }
  }
  if (failed > 0) {
    return { error: `${sent} sent, ${failed} failed. Tap Send work again to send the ${failed} left.` }
  }
  if (sent === 0) return { error: 'Nothing left to send.' }
  return { ok: `${plural(sent, 'school')} sent to ${workerName}.`, reached: [workerName], notReached: [] }
}

export async function cancelAssignment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ assignmentId: id }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const db = supabaseAdmin()
  // Work that is in or approved is owed an answer or money, so it stays.
  const { data, error } = await db
    .from('flyer_assignments')
    .update({ status: 'cancelled' })
    .eq('id', parsed.data.assignmentId)
    .in('status', ['planned', 'sent', 'rejected'])
    .select('sent_at')
    .maybeSingle()
  if (error) return { error: error.message }

  if (!data) {
    const { data: now } = await db
      .from('flyer_assignments').select('status').eq('id', parsed.data.assignmentId).maybeSingle()
    if (!now) return { error: 'That assignment was not found.' }
    if (now.status === 'cancelled') return { ok: 'Already cancelled.' }
    return { error: 'The photo is already in, so this cannot be cancelled.' }
  }

  refresh()
  return {
    ok: data.sent_at ? 'Cancelled. The worker already has this school and was not told.' : 'Cancelled.',
  }
}

const reviewSchema = z
  .object({
    assignmentId: id,
    verdict: z.enum(['approve', 'reject'], { message: 'Approve or reject' }),
    reason: z
      .enum(REJECT_REASONS.map((r) => r.value) as [RejectReason, ...RejectReason[]], {
        message: 'Pick a reason from the list',
      })
      .nullable().optional(),
  })
  .refine((v) => v.verdict === 'approve' || v.reason, {
    path: ['reason'], message: 'Pick why the photo is rejected',
  })

export async function reviewAssignment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = reviewSchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const { reviewPhoto } = await import('@/lib/marketing/send')
  const result = await reviewPhoto(v.assignmentId, v.verdict, v.reason ?? null)

  refresh()
  if (!result.ok) return { error: result.error }
  const done = v.verdict === 'approve' ? 'Approved' : 'Rejected'
  return {
    ok: result.told
      ? `${done}. ${result.workerName} was told.`
      : `${done}, but the message to ${result.workerName} did not go through.`,
  }
}

const paySchema = z.object({
  workerId: id,
  ref: text(120),
  /** The figure on the button. Optional, but it is what stops a stale page settling more than was sent. */
  expectedCents: z.coerce.number().int().nonnegative().nullable().optional(),
})

/** He has sent the money. Settles every approved school this worker is still owed for. */
export async function markWorkerPaid(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = paySchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const { settleWorker } = await import('@/lib/marketing/pay')
  const result = await settleWorker(v.workerId, v.ref ?? null, v.expectedCents ?? null)

  refresh()
  if (!result.ok) return { error: result.error }
  if (result.schools === 0) return { ok: 'Nothing is owed. It was already marked paid.' }
  return { ok: `${formatEtb(result.cents)} ETB marked paid for ${plural(result.schools, 'school')}.` }
}

/** A blank number is allowed. `undefined` means it was not on the form. */
function workerPhone(typed: string | null | undefined): { e164: string | null | undefined } | { error: string } {
  if (!typed) return { e164: typed === undefined ? undefined : null }
  const checked = normalizePhone(typed)
  return checked.ok ? { e164: checked.e164 } : { error: phoneProblem(checked.reason) }
}

export async function addWorker(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ fullName: name, phone: text(30) }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const phone = workerPhone(parsed.data.phone)
  if ('error' in phone) return phone

  const { error } = await supabaseAdmin().from('flyer_workers').insert({
    full_name: parsed.data.fullName,
    phone: phone.e164 ?? null,
    invite_token: randomBytes(24).toString('hex'),
  })
  if (error) return { error: error.message }

  refresh()
  return { ok: `${parsed.data.fullName} added. Share the link so they can open the bot.` }
}

/**
 * Correct a worker, or stop giving them work. Fields: `workerId`, `fullName`,
 * `phone`, `active`; only the ones on the form change. Somebody inactive cannot
 * be assigned or sent schools, and can still send photos and be paid.
 */
export async function updateWorker(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z
    .object({ workerId: id, fullName: name.optional(), phone: text(30), active: flag.optional() })
    .safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data
  const phone = workerPhone(v.phone)
  if ('error' in phone) return phone

  const row = present({ full_name: v.fullName, phone: phone.e164, active: v.active })
  if (Object.keys(row).length === 0) return { error: 'Nothing to change.' }

  const db = supabaseAdmin()
  const { data, error } = await db
    .from('flyer_workers').update(row).eq('id', v.workerId).select('full_name').maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'That worker was not found.' }
  refresh()
  if (v.active !== false) return { ok: `${data.full_name} saved.` }

  const { count } = await db
    .from('flyer_assignments').select('id', { count: 'exact', head: true })
    .eq('worker_id', v.workerId).eq('status', 'planned')
  return {
    ok: `${data.full_name} gets no new work.${count ? ` ${plural(count, 'school')} not sent yet: cancel them and give them to somebody else.` : ''}`,
  }
}

const coordinate = (limit: number) => z.coerce.number().min(-limit).max(limit).nullable().optional()

const schoolSchema = z.object({
  schoolId: optionalId,
  name: name.optional(),
  subCity: text(80),
  area: text(120),
  levels: text(120),
  curriculum: text(120),
  feeBand: z.enum(['premium', 'high', 'mid', 'unknown']).optional(),
  feeNote: text(300),
  phone: text(120),
  website: z.string().trim().max(300).regex(/^https?:\/\//i, 'Start it with https://').nullable().optional(),
  lat: coordinate(90),
  lng: coordinate(180),
  priority: z.coerce.number().int().min(1, 'From 1 to 5').max(5, 'From 1 to 5').optional(),
  priorityReason: text(300),
  notes: text(1000),
  active: flag.optional(),
})

/** With a schoolId it edits, touching only the fields on the form. Without one it adds. */
export async function saveSchool(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = schoolSchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const row = present({
    name: v.name, sub_city: v.subCity, area: v.area, levels: v.levels, curriculum: v.curriculum,
    fee_band: v.feeBand, fee_note: v.feeNote, phone: v.phone, website: v.website,
    lat: v.lat, lng: v.lng, priority: v.priority, priority_reason: v.priorityReason,
    notes: v.notes, active: v.active,
  })

  const db = supabaseAdmin()
  if (!v.schoolId && !v.name) return { error: 'Write the school name.' }
  if (v.schoolId && Object.keys(row).length === 0) return { error: 'Nothing to change.' }

  const { data, error } = v.schoolId
    ? await db.from('schools').update(row).eq('id', v.schoolId).select('name').maybeSingle()
    : await db.from('schools').insert(row).select('name').maybeSingle()

  if (error?.code === '23505') return { error: 'A school with this name is already listed in that sub-city.' }
  if (error) return { error: error.message }
  if (!data) return { error: 'That school was not found.' }

  refresh()
  return { ok: `${data.name} saved.` }
}
