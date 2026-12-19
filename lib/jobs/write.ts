import { writePost } from '@/lib/ai/provider'
import type { JobFields } from '@/lib/ai/types'
import { supabaseAdmin } from '@/lib/supabase/admin'

/** A stored job, as the post writer wants it. */
export function fieldsOfJob(job: Record<string, any>): JobFields {
  return {
    subject: job.subject,
    grade: job.grade,
    area: job.area,
    daysPerWeek: job.days_per_week,
    hoursPerSession: job.hours_per_session === null ? null : Number(job.hours_per_session),
    rateAmount: Number(job.rate_amount),
    ratePeriod: job.rate_period,
    genderPref: job.gender_pref,
    startsOn: job.starts_on,
    notes: job.notes,
    landmark: job.landmark,
    school: job.school,
    requirement: job.requirement,
    commissionPercent: Number(job.commission_percent),
    jobNumber: job.id,
  }
}

/**
 * Put the job's number on its post, which nobody knows until it is saved.
 * Never throws: a post without a number is still a post.
 */
export async function numberThePost(jobId: number): Promise<void> {
  try {
    const db = supabaseAdmin()
    const { data: job } = await db.from('job_posts').select('*').eq('id', jobId).single().throwOnError()
    const draft = await writePost(fieldsOfJob(job))
    await db.from('job_posts').update({ body: draft.body, generated_by: draft.generatedBy })
      .eq('id', jobId).eq('body_edited', false).is('approved_at', null).throwOnError()
  } catch (err) {
    console.error('could not number the post', err instanceof Error ? err.message : err)
  }
}
