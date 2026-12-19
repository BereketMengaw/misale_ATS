'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { currentOperator, NOT_OPERATOR } from '@/lib/auth/operator'
import { day, firstProblem, id as rowId, valuesOf } from '@/lib/forms'
import { newExpiry } from '@/lib/jobs/expiry'
import { addisToday, daysLate } from '@/lib/plan/week'
import { CLOSE_REASONS, END_REASONS } from '@/lib/placements/options'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { normalizeFormData, parseJobFields, toAiFields } from '@/lib/jobs/fields'
import { writePost } from '@/lib/ai/provider'
import { leadPhone } from '@/lib/leads/to-job'
import { notReachedSentence, type ReachState } from '@/lib/action-state'
import type { ActionState } from '@/components/ui/action-form'

export type FormState = { errors?: Record<string, string> }

export async function createJob(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await currentOperator())) return { errors: { form: NOT_OPERATOR.error } }
  const parsed = parseJobFields(normalizeFormData(formData))
  if (!parsed.ok) return { errors: parsed.errors }

  const values = parsed.values
  const draft = await writePost(toAiFields(values))

  const { data, error } = await supabaseAdmin()
    .from('job_posts')
    .insert({
      subject: values.subject,
      grade: values.grade,
      area: values.area,
      days_per_week: values.daysPerWeek,
      hours_per_session: values.hoursPerSession,
      rate_amount: values.rateAmount,
      rate_period: values.ratePeriod,
      gender_pref: values.genderPref,
      starts_on: values.startsOn,
      notes: values.notes,
      commission_percent: values.commissionPercent,
      body: draft.body,
      generated_by: draft.generatedBy,
      expires_at: await newExpiry(),
      created_by: await currentOperator(),
    })
    .select('id')
    .single()

  if (error) return { errors: { form: error.message } }

  revalidatePath('/dashboard/jobs')
  redirect(`/dashboard/jobs/${data.id}`)
}

/** Re-run the writer from the stored fields. Discards any hand edits. */
export async function regenerateJob(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const id = Number(formData.get('id'))
  const db = supabaseAdmin()

  const { data: job, error } = await db.from('job_posts').select('*').eq('id', id).single()
  if (error || !job) return

  const draft = await writePost({
    subject: job.subject,
    grade: job.grade,
    area: job.area,
    daysPerWeek: job.days_per_week,
    hoursPerSession: job.hours_per_session,
    rateAmount: Number(job.rate_amount),
    ratePeriod: job.rate_period,
    genderPref: job.gender_pref,
    startsOn: job.starts_on,
    notes: job.notes,
    commissionPercent: Number(job.commission_percent),
  })

  await db
    .from('job_posts')
    .update({
      body: draft.body,
      generated_by: draft.generatedBy,
      body_edited: false,
      approved_at: null,
    })
    .eq('id', id)
    .throwOnError()

  revalidatePath(`/dashboard/jobs/${id}`)
}

/** Hand edits win over the generator until the operator regenerates. */
export async function saveBody(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const id = Number(formData.get('id'))
  const body = String(formData.get('body') ?? '').trim()
  if (!id || !body) return

  await supabaseAdmin()
    .from('job_posts')
    .update({ body, body_edited: true, approved_at: null })
    .eq('id', id)
    .throwOnError()

  revalidatePath(`/dashboard/jobs/${id}`)
}

/**
 * Approve marks the draft ready. It does not publish — step 3 owns the move
 * to `open`, the channels and the Apply deep link.
 */
export async function setApproval(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const id = Number(formData.get('id'))
  const approve = formData.get('approve') === '1'
  if (!id) return

  await supabaseAdmin()
    .from('job_posts')
    .update({ approved_at: approve ? new Date().toISOString() : null })
    .eq('id', id)
    .throwOnError()

  revalidatePath(`/dashboard/jobs/${id}`)
  revalidatePath('/dashboard/jobs')
  revalidatePath('/dashboard')
}

/** Publish an approved job to the selected channels. */
export async function publishToChannels(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const id = Number(formData.get('id'))
  const channelIds = formData
    .getAll('channelIds')
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n))

  if (!id || channelIds.length === 0) return

  const { publishJob } = await import('@/lib/telegram/publish')
  await publishJob(id, channelIds, await currentOperator())

  revalidatePath(`/dashboard/jobs/${id}`)
  revalidatePath('/dashboard/jobs')
  revalidatePath('/dashboard')
}

/**
 * A channel the bot cannot post to. The operator pastes the pack, then stamps
 * it here — which is what makes the post countable and closable later.
 */
export async function markManualPosted(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const publicationId = Number(formData.get('publicationId'))
  const jobId = Number(formData.get('id'))
  if (!publicationId) return

  const db = supabaseAdmin()
  await db
    .from('post_publications')
    .update({ posted_at: new Date().toISOString(), posted_by: await currentOperator() })
    .eq('id', publicationId)
    .throwOnError()

  await db.from('job_posts').update({ status: 'open' }).eq('id', jobId).eq('status', 'draft').throwOnError()

  revalidatePath(`/dashboard/jobs/${jobId}`)
  revalidatePath('/dashboard/jobs')
  revalidatePath('/dashboard')
}

/** A step that stopped half way. An action that throws shows him a blank failure. */
function failed(err: unknown) {
  console.error('a job action failed', err instanceof Error ? err.message : err)
  return {
    ok: false as const, presented: 0, messaged: 0, reached: [], notReached: [],
    error: 'Something went wrong. Look at the job before you try again.',
  }
}

/**
 * Ask the top N to accept the commission. The 3, then the 5.
 *
 * It reports refusals. presentBatch declines when nobody is eligible — an
 * applicant the job's gender preference bars, for instance — and swallowing
 * that left the operator clicking a button that did nothing.
 */
export async function presentTop(_prev: ActionState, formData: FormData): Promise<ReachState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  return ask(operator, Number(formData.get('id')), Number(formData.get('size')), false)
}

/** Ask only the tutors Telegram could not reach last time. Field: `id`, the job. */
export async function askAgain(_prev: ActionState, formData: FormData): Promise<ReachState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  return ask(operator, Number(formData.get('id')), 20, true)
}

async function ask(operator: string, jobId: number, size: number, again: boolean): Promise<ReachState> {
  if (!jobId || !size) return { error: 'Missing job.' }

  const { presentBatch } = await import('@/lib/hiring/service')
  const result = await presentBatch(jobId, size, operator, again).catch(failed)

  revalidatePath(`/dashboard/jobs/${jobId}`)
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/jobs')

  if (result.error) return { error: result.error }
  if (result.presented === 0) return { error: 'Nobody new to ask.' }
  const { reached, notReached } = result
  const missed = notReachedSentence(notReached)
  if (reached.length === 0) return { error: `Nobody was asked. ${missed}`, reached, notReached }
  return {
    ok: `Asked ${reached.length}: ${reached.join(', ')}.${missed && ` ${missed} They were not asked.`}`,
    reached, notReached,
  }
}

/**
 * Hire. Closes the job, tells the tutor, tells everyone else honestly, and
 * rewrites every channel post to FILLED.
 */
export async function hire(_prev: ActionState, formData: FormData): Promise<ReachState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const jobId = Number(formData.get('id'))
  const applicationId = Number(formData.get('applicationId'))
  if (!jobId || !applicationId) return { error: 'Missing application.' }

  const { hireCandidate } = await import('@/lib/hiring/service')
  const result = await hireCandidate(applicationId, await currentOperator()).catch(failed)

  revalidatePath(`/dashboard/jobs/${jobId}`)
  revalidatePath('/dashboard/jobs')
  revalidatePath('/dashboard')

  if (!result.ok) return { error: result.error }
  if (!result.hiredName) return { ok: 'Already hired.' }
  const { reached = [], notReached = [] } = result
  if (result.problems?.length) {
    return { error: `Hired, but not everything finished. ${result.problems.join(' ')}`, reached, notReached }
  }
  const others = reached.length - 1
  return {
    ok: `Hired. ${result.hiredName} was told${others > 0 ? `, and ${others} other${others === 1 ? '' : 's'}` : ''}.`,
    reached, notReached,
  }
}

/** Kept for the form that calls it without showing a result. See addParent. */
export async function setClient(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  await addParent({}, formData)
}

/**
 * Attach the parent paying for the lessons, before the hire or after it.
 *
 * After it, the placement gets them in the same step, because the placement is
 * what is billed, and the introduction goes into "To send". A parent we already
 * have under that phone number is reused. With only `id`, it fills a placement
 * that is missing the parent its job already has.
 */
export async function addParent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const jobId = Number(formData.get('id'))
  const fullName = String(formData.get('clientName') ?? '').trim()
  const typed = String(formData.get('clientPhone') ?? '').trim()
  if (!jobId) return { error: 'Missing job.' }

  const phone = typed ? leadPhone(typed) : null
  if (typed && !phone) return { error: 'Use an Ethiopian number, like 0911234567.' }

  const { data, error } = await supabaseAdmin().rpc('set_job_client', {
    p_job_id: jobId, p_name: fullName.slice(0, 120) || null, p_phone: phone,
  })
  if (error) return { error: error.message }

  const { outcome, filled_placement_id: placementId } = (data as {
    outcome: string; filled_placement_id: number | null
  }[])[0]
  if (outcome === 'not-found') return { error: 'That job was not found.' }
  if (outcome === 'no-name') return { error: "Write the parent's name." }

  let introduced = true
  if (placementId) {
    const { queueIntroduction } = await import('@/lib/hiring/service')
    introduced = await queueIntroduction(placementId).catch(() => false)
  }

  revalidatePath(`/dashboard/jobs/${jobId}`)
  revalidatePath('/dashboard')
  if (outcome === 'already' && !placementId) return { ok: 'This job already has a parent.' }
  if (!placementId) return { ok: 'Parent saved.' }
  return {
    ok: introduced
      ? 'Parent saved. They will be billed, and the introduction is in To send.'
      : 'Parent saved, and they will be billed. No introduction was added to To send.',
  }
}

/** Message the matching tutors already in the pool. */
export async function messageTalentPool(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const jobId = Number(formData.get('id'))
  if (!jobId) return

  const { sendTalentDms } = await import('@/lib/talent/service')
  await sendTalentDms(jobId)

  revalidatePath(`/dashboard/jobs/${jobId}`)
}

export type ScheduleState = { error?: string; ok?: string }

/** Draft invoices follow the dates. The save already happened, so a failure here is only said. */
async function repriced(placementId: number): Promise<string> {
  const { priceDraftsAgain } = await import('@/lib/invoices/service')
  try {
    const { changed, cancelled } = await priceDraftsAgain(placementId)
    revalidatePath('/dashboard/money')
    revalidatePath('/dashboard')
    return [
      changed > 0 ? `${changed} draft invoice${changed === 1 ? ' has' : 's have'} a new amount.` : '',
      cancelled > 0 ? 'The last month had no lessons, so its draft was cancelled.' : '',
    ].filter(Boolean).join(' ')
  } catch (err) {
    console.error('could not work out the drafts again', err instanceof Error ? err.message : err)
    return 'Draft invoices were not worked out again. They will be when you send them.'
  }
}

/**
 * Records what was agreed for the placement. Nothing is scheduled and nothing
 * is sent. It lives with the job's actions because the placement is now shown
 * inside its job rather than on a page of its own.
 */
export async function setSchedule(_prev: ScheduleState, formData: FormData): Promise<ScheduleState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const placementId = Number(formData.get('id'))
  const { DAY_INDEX } = await import('@/lib/placements/schedule')
  const days = formData.getAll('days').map(String).filter((d) => d in DAY_INDEX)
  const time = String(formData.get('time') ?? '').trim()
  const hours = Number(formData.get('hours'))
  const startsOn = String(formData.get('startsOn') ?? '').trim() || null
  const endsOn = String(formData.get('endsOn') ?? '').trim() || null

  if (!placementId) return { error: 'Missing placement.' }
  if (days.length === 0) return { error: 'Pick at least one day.' }

  const { setPlacementSchedule } = await import('@/lib/placements/service')
  const result = await setPlacementSchedule(placementId, { days, time, hours }, startsOn, endsOn)
  if (!result.ok) return { error: result.error }

  const { data: placement } = await supabaseAdmin()
    .from('placements')
    .select('job_post_id')
    .eq('id', placementId)
    .maybeSingle()

  if (placement) revalidatePath(`/dashboard/jobs/${placement.job_post_id}`)

  const drafts = await repriced(placementId)
  return { ok: ['Saved.', drafts].filter(Boolean).join(' ') }
}

/**
 * Change a job's facts after it exists.
 *
 * Until this, subject, area, rate, commission and the gender preference were
 * write-once: a job asking for a female tutor could only be corrected in the
 * database, and the gender preference is a hard filter that decides who can be
 * asked at all. "Rewrite from fields" reads these; it never could change them.
 *
 * The post is regenerated when it was machine-written, and left alone when it
 * was edited by hand — rewriting over somebody's own words is not a save.
 * Either way approval is cleared, because the facts he approved have moved.
 */
export async function updateJob(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await currentOperator())) return { errors: { form: NOT_OPERATOR.error } }
  const id = Number(formData.get('id'))
  if (!id) return { errors: { form: 'Missing job.' } }

  const parsed = parseJobFields(normalizeFormData(formData))
  if (!parsed.ok) return { errors: parsed.errors }

  const values = parsed.values
  const db = supabaseAdmin()

  const { data: job } = await db
    .from('job_posts')
    .select('id, body_edited')
    .eq('id', id)
    .maybeSingle()
  if (!job) return { errors: { form: 'Job not found.' } }

  const fields = {
    subject: values.subject,
    grade: values.grade,
    area: values.area,
    days_per_week: values.daysPerWeek,
    hours_per_session: values.hoursPerSession,
    rate_amount: values.rateAmount,
    rate_period: values.ratePeriod,
    gender_pref: values.genderPref,
    starts_on: values.startsOn,
    notes: values.notes,
    commission_percent: values.commissionPercent,
    approved_at: null,
  }

  const rewrite = !job.body_edited
  const draft = rewrite ? await writePost(toAiFields(values)) : null

  const { error } = await db
    .from('job_posts')
    .update(
      draft
        ? { ...fields, body: draft.body, generated_by: draft.generatedBy, body_edited: false }
        : fields,
    )
    .eq('id', id)

  if (error) return { errors: { form: error.message } }

  revalidatePath(`/dashboard/jobs/${id}`)
  revalidatePath('/dashboard/jobs')
  revalidatePath('/dashboard')
  redirect(`/dashboard/jobs/${id}`)
}

// ---------------------------------------------------------------------------
// Posting, closing, and keeping a job open
// ---------------------------------------------------------------------------

function refreshJob(jobId: number): void {
  revalidatePath(`/dashboard/jobs/${jobId}`)
  revalidatePath('/dashboard/jobs')
  revalidatePath('/dashboard')
}

/** Approve and publish in one tap. Channels already posted to are left alone. */
export async function approveAndPost(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  const parsed = z
    .object({ id: rowId, channelIds: z.array(rowId).min(1, 'Pick at least one') })
    .safeParse({ id: formData.get('id'), channelIds: formData.getAll('channelIds') })
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const { id, channelIds } = parsed.data

  const db = supabaseAdmin()
  const { data: job } = await db.from('job_posts').select('status, approved_at').eq('id', id).maybeSingle()
  if (!job) return { error: 'That job was not found.' }
  if (job.status !== 'draft' && job.status !== 'open') return { error: 'This job is closed.' }

  if (!job.approved_at) {
    const { error } = await db
      .from('job_posts').update({ approved_at: new Date().toISOString() }).eq('id', id).is('approved_at', null)
    if (error) return { error: error.message }
  }

  let outcomes
  try {
    const { publishJob } = await import('@/lib/telegram/publish')
    outcomes = await publishJob(id, channelIds, operator)
  } catch (err) {
    console.error('approveAndPost failed', err instanceof Error ? err.message : err)
    refreshJob(id)
    return { error: 'Approved, but posting stopped part way. Look at the channels, then post again. Nothing is posted twice.' }
  }
  refreshJob(id)

  const posted = outcomes.filter((o) => o.state === 'posted').length
  const byHand = outcomes.filter((o) => o.state === 'by-hand').length
  const failed = outcomes.filter((o) => o.state === 'failed')
  const unsure = outcomes.filter((o) => o.state === 'unknown')
  const sending = outcomes.filter((o) => o.state === 'sending')
  const parts = [
    posted > 0 ? `Posted to ${posted} channel${posted === 1 ? '' : 's'}.` : '',
    byHand > 0 ? `${byHand} to post by hand: copy the text below.` : '',
    failed.length > 0 ? `Failed: ${failed.map((o) => `${o.channelTitle} (${o.detail})`).join(', ')}.` : '',
    ...unsure.map((o) => `${o.channelTitle}: ${o.detail}`),
    sending.length > 0 ? `Being posted right now: ${sending.map((o) => o.channelTitle).join(', ')}.` : '',
  ].filter(Boolean)
  if (parts.length === 0) return { error: 'Approved, but none of those channels were found.' }
  return failed.length + unsure.length > 0 ? { error: parts.join(' ') } : { ok: parts.join(' ') }
}

const onePost = z.object({ id: rowId, channelId: rowId, attempt: z.string().max(60).nullable().optional() })

/**
 * Send a post that did not arrive again, to its one channel.
 *
 * When Telegram never answered, the post may be there. Then it refuses unless
 * the form carries `attempt` (from channelPosts or Today), which is his word
 * that he looked and that one is not there.
 */
export async function retryPost(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  const parsed = onePost.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const { id, channelId, attempt } = parsed.data

  const { retryPublication } = await import('@/lib/telegram/publish')
  const result = await retryPublication(id, channelId, operator, attempt ?? null).catch(postFailed)
  refreshJob(id)
  return result.ok ? { ok: result.message } : { error: result.message }
}

/** "It is there": Telegram never answered, he looked, and the post is up. Fields: `id`, `channelId`. */
export async function markPostThere(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  const parsed = onePost.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const { id, channelId } = parsed.data

  const { confirmPublication } = await import('@/lib/telegram/publish')
  const result = await confirmPublication(id, channelId, operator).catch(postFailed)
  refreshJob(id)
  return result.ok ? { ok: result.message } : { error: result.message }
}

function postFailed(err: unknown) {
  console.error('a post action failed', err instanceof Error ? err.message : err)
  return { ok: false, message: 'Something went wrong. Look at the channel before you try again.' }
}

export async function closeJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z
    .object({ id: rowId, reason: z.enum(valuesOf(CLOSE_REASONS), { message: 'Pick one from the list' }) })
    .safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const { closeJobWithReason } = await import('@/lib/hiring/service')
  const result = await closeJobWithReason(parsed.data.id, parsed.data.reason).catch(failed)
  if (!result.ok) return { error: result.error }
  refreshJob(parsed.data.id)

  const parts = [
    'Closed.',
    result.byHand > 0 ? `${result.byHand} post${result.byHand === 1 ? '' : 's'} made by hand: take them down yourself.` : '',
    result.waiting > 0 ? `${result.waiting} tutor${result.waiting === 1 ? '' : 's'} you asked: nobody has told them.` : '',
  ].filter(Boolean)
  if (result.postsFailed > 0) {
    return { error: `${parts.join(' ')} ${result.postsFailed} channel post(s) could not be changed. Tap Close again to retry.` }
  }
  return { ok: parts.join(' ') }
}

/** Take applications again on a job that ran out of days. The posts already up work again. */
export async function extendJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ id: rowId }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const expiresAt = await newExpiry()
  const { data, error } = await supabaseAdmin()
    .from('job_posts').update({ expires_at: expiresAt })
    .eq('id', parsed.data.id).eq('status', 'open').select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'This job is not live.' }

  refreshJob(parsed.data.id)
  return { ok: `Open until ${expiresAt.slice(0, 10)}.` }
}

// ---------------------------------------------------------------------------
// When a placement ends
// ---------------------------------------------------------------------------

export async function endPlacement(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  const parsed = z
    .object({
      placementId: rowId,
      lastDay: day,
      reason: z.enum(valuesOf(END_REASONS), { message: 'Pick one from the list' }),
    })
    .safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  // A mistyped year would stop a family being billed, or bill them for years.
  if (Math.abs(daysLate(v.lastDay, addisToday())) > 366) return { error: 'Check the year of the last day.' }

  const { endPlacementOn } = await import('@/lib/placements/service')
  const result = await endPlacementOn(v.placementId, v.lastDay, v.reason, operator)
  if (!result.ok) return { error: result.error }

  refreshJob(result.jobId)
  revalidatePath('/dashboard/money')
  if (result.already) return { ok: `Already ended. The last day was ${result.lastDay}.` }
  const drafts = await repriced(v.placementId)
  return {
    ok: [
      `Ended. The last day is ${result.lastDay}.`,
      result.cancelled > 0 ? `${result.cancelled} later draft invoice${result.cancelled === 1 ? '' : 's'} cancelled.` : '',
      drafts,
      result.toCheck > 0 && !drafts ? 'The draft for the last month is marked for you to check.' : '',
      result.alreadySent.length > 0
        ? `Already sent for days after it: ${result.alreadySent.join(', ')}. Settle with the family.`
        : '',
    ].filter(Boolean).join(' '),
  }
}

export type ReplacementState = ActionState & { jobId?: number }

/** A new draft job for the same family. Tapping again gives the same job back. */
export async function findReplacement(_prev: ReplacementState, formData: FormData): Promise<ReplacementState> {
  const operator = await currentOperator()
  if (!operator) return NOT_OPERATOR
  const parsed = z.object({ placementId: rowId }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const { replacementJob } = await import('@/lib/placements/service')
  const result = await replacementJob(parsed.data.placementId, operator).catch(failed)
  if (!result.ok) return { error: result.error }

  refreshJob(result.jobId)
  return {
    ok: result.created ? 'New job made. Read the post, then post it.' : 'This placement already has a new job.',
    jobId: result.jobId,
  }
}
