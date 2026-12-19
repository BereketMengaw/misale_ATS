import { writePost } from '@/lib/ai/provider'
import { newExpiry } from '@/lib/jobs/expiry'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { deriveSchedule, isValidSchedule, type Schedule } from './schedule'

/**
 * The embed names its foreign key on purpose: job_posts.hired_application_id
 * points back at applications, so there are TWO relationships between these
 * tables and an unqualified `job_posts(...)` is rejected as ambiguous.
 */
type HiredApplication = {
  candidates: { availability: unknown } | null
  job_posts: { rate_period: string; days_per_week: number; hours_per_session: number | null } | null
}

const HIRED_APPLICATION_SELECT =
  'candidates(availability), ' +
  'job_posts!applications_job_post_id_fkey(rate_period, days_per_week, hours_per_session)'

/**
 * A first schedule from what both sides already said: the job's days a week and
 * session length, the tutor's own availability. A placement with none cannot be
 * billed or priced, which used to mean the operator had to set one by hand
 * before anything about the money worked. Provisional: the job page overwrites
 * it with whatever they actually agree. Null when it cannot be known.
 */
export async function scheduleForHire(applicationId: number): Promise<Schedule | null> {
  const { data: app, error } = await supabaseAdmin()
    .from('applications')
    .select(HIRED_APPLICATION_SELECT)
    .eq('id', applicationId)
    .maybeSingle<HiredApplication>()

  if (error) throw new Error(error.message)
  const job = app?.job_posts
  if (!job) return null

  return deriveSchedule({
    daysPerWeek: job.days_per_week,
    hoursPerSession: job.hours_per_session === null ? null : Number(job.hours_per_session),
    ratePeriod: job.rate_period as 'per_hour' | 'per_session' | 'per_month',
    availability: (app.candidates?.availability ?? null) as Record<string, string[]> | null,
  }).schedule
}

/** Record what was agreed. Nothing is scheduled or sent — it is a note. */
export async function setPlacementSchedule(
  placementId: number,
  schedule: Schedule,
  startsOn: string | null,
  endsOn: string | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!isValidSchedule(schedule)) return { ok: false, error: 'That schedule is not valid.' }

  const { error } = await supabaseAdmin()
    .from('placements')
    .update({ schedule, starts_on: startsOn, ends_on: endsOn })
    .eq('id', placementId)

  if (error?.message.includes('placement_ended_has_last_day')) {
    return { ok: false, error: 'This placement has ended, so it needs a last day.' }
  }
  return error ? { ok: false, error: error.message } : { ok: true }
}

// ---------------------------------------------------------------------------
// Ending one, and finding the family somebody else
// ---------------------------------------------------------------------------

export type EndResult =
  | { ok: true; already: boolean; jobId: number; lastDay: string; cancelled: number; toCheck: number; alreadySent: string[] }
  | { ok: false; error: string }

export async function endPlacementOn(
  placementId: number,
  lastDay: string,
  reason: string,
  operatorId: string,
): Promise<EndResult> {
  const { data, error } = await supabaseAdmin().rpc('end_placement', {
    p_placement_id: placementId, p_last_day: lastDay, p_reason: reason, p_operator: operatorId,
  })
  if (error) return { ok: false, error: error.message }

  const r = (data as {
    outcome: string; job_post_id: number; last_day: string; cancelled: number; to_check: number; already_sent: string[]
  }[])[0]
  if (r.outcome === 'not-found') return { ok: false, error: 'That placement was not found.' }
  if (r.outcome === 'before-start') return { ok: false, error: `Lessons only start on ${r.last_day}.` }
  return {
    ok: true, already: r.outcome === 'already', jobId: r.job_post_id, lastDay: r.last_day,
    cancelled: r.cancelled, toCheck: r.to_check, alreadySent: r.already_sent,
  }
}

export type ReplacementResult =
  | { ok: true; jobId: number; created: boolean }
  | { ok: false; error: string }

/**
 * A new draft job for the same family. A new one, not the old one opened again,
 * because the job page and the billing both read one placement per job.
 */
export async function replacementJob(placementId: number, operatorId: string): Promise<ReplacementResult> {
  const db = supabaseAdmin()

  const { data: placement } = await db
    .from('placements').select('job_post_id').eq('id', placementId).maybeSingle().throwOnError()
  const { data: job } = placement
    ? await db.from('job_posts').select('*').eq('id', placement.job_post_id).maybeSingle().throwOnError()
    : { data: null }
  if (!job) return { ok: false, error: 'That placement was not found.' }

  // Written again because the old post may name a start date that has passed.
  // Words he wrote himself are kept: he reads the draft before it goes out.
  const draft = job.body_edited
    ? null
    : await writePost({
        subject: job.subject, grade: job.grade, area: job.area,
        daysPerWeek: job.days_per_week,
        hoursPerSession: job.hours_per_session === null ? null : Number(job.hours_per_session),
        rateAmount: Number(job.rate_amount), ratePeriod: job.rate_period, genderPref: job.gender_pref,
        startsOn: null, notes: job.notes, commissionPercent: Number(job.commission_percent),
      })

  const { data, error } = await db.rpc('replace_placement', {
    p_placement_id: placementId,
    p_body: draft?.body ?? null,
    p_generated_by: draft?.generatedBy ?? null,
    p_expires_at: await newExpiry(),
    p_operator: operatorId,
  })
  if (error) return { ok: false, error: error.message }

  const row = (data as { job_post_id: number; created: boolean }[])[0]
  if (!row) return { ok: false, error: 'That placement was not found.' }
  return { ok: true, jobId: row.job_post_id, created: row.created }
}
