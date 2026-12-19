import { requireOperator } from '@/lib/auth/operator'
import { addisToday } from '@/lib/plan/week'
import { monthBounds } from '@/lib/money/month'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import { centsByMonth, jobsByStage, lastMonths, topAreas, type MonthPoint, type Slice } from './charts'
import { collectSources } from './sources'

export type RecentApplicant = {
  id: number; jobId: number; candidateId: number; name: string; job: string; area: string; status: string; appliedOn: string
}

/** Null means it could not be read, which is not the same as none. */
export type Overview = {
  commission: MonthPoint[] | null
  jobs: Slice[] | null
  areas: { top: Slice[]; known: number; unknown: number } | null
  recent: RecentApplicant[] | null
}

/**
 * How the agency is going, for the charts under the day's work. Commission is
 * counted in the month the family paid, the same as Money → Month.
 */
export async function loadOverview(): Promise<Overview> {
  await requireOperator()
  const db = supabaseAdmin()
  const { load } = collectSources()
  const months = lastMonths(addisToday().slice(0, 7), 12)
  const [year, month] = months[0].split('-').map(Number)

  const [commission, jobs, areas, recent] = await Promise.all([
    load('commission by month', async () => {
      const paid = await allRows<{ commission_cents: number; paid_at: string }>((a, b) =>
        db.from('invoices').select('commission_cents, paid_at').eq('status', 'paid')
          .gte('paid_at', monthBounds(year, month).from).order('id').range(a, b))
      return centsByMonth(
        paid.map((i) => ({ period: addisToday(new Date(i.paid_at)).slice(0, 7), cents: Number(i.commission_cents) })),
        months,
      )
    }, null),
    load('jobs by stage', async () =>
      jobsByStage((await allRows<{ status: string }>((a, b) =>
        db.from('job_posts').select('status').order('id').range(a, b))).map((j) => j.status)), null),
    load('tutors by area', async () =>
      topAreas((await allRows<{ area: string | null }>((a, b) =>
        db.from('candidates').select('area').eq('status', 'active').order('id').range(a, b))).map((c) => c.area)), null),
    load('latest applicants', async () => {
      // The foreign key is named for the reason given in today.ts.
      const { data } = await db.from('applications')
        .select('id, status, created_at, candidate_id, candidates(full_name), job_posts!applications_job_post_id_fkey(id, subject, grade, area)')
        .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(6)
        .returns<{
          id: number; status: string; created_at: string; candidate_id: number
          candidates: { full_name: string | null } | null
          job_posts: { id: number; subject: string; grade: string; area: string }
        }[]>()
        .throwOnError()
      return (data ?? []).map((a): RecentApplicant => ({
        id: a.id, jobId: a.job_posts.id, candidateId: a.candidate_id, name: a.candidates?.full_name ?? 'Unnamed',
        job: `${a.job_posts.subject} · ${a.job_posts.grade}`, area: a.job_posts.area,
        status: a.status, appliedOn: addisToday(new Date(a.created_at)),
      }))
    }, null),
  ])

  return { commission, jobs, areas, recent }
}
