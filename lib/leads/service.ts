import { writePost } from '@/lib/ai/provider'
import { numberThePost } from '@/lib/jobs/write'
import { requireOperator } from '@/lib/auth/operator'
import { newExpiry } from '@/lib/jobs/expiry'
import { toAiFields } from '@/lib/jobs/fields'
import { addisToday } from '@/lib/plan/week'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import { leadToJobFields, missingForJob, phoneKey, type LeadFacts } from './to-job'
import type { KnownParent, Lead, Leads, LeadSource, LeadStatus } from './types'

/** Parents who rang. Loaders are operator only; `makeJobFromLead` is called from an action that checked. */

const COLUMNS = '*, schools(name), campaigns(name)'

type LeadRow = {
  id: number; parent_name: string | null; phone: string; area: string | null; grade: string | null
  subject: string | null; days_per_week: number | null; budget_cents: number | null
  budget_period: LeadFacts['budgetPeriod']; hours_per_day: number | null
  source: LeadSource; school_id: number | null; campaign_id: number | null; status: LeadStatus
  call_back_on: string | null; lost_reason: string | null; notes: string | null
  client_id: number | null; job_post_id: number | null; created_at: string
  schools: { name: string } | null; campaigns: { name: string } | null
}

function facts(r: LeadRow): LeadFacts {
  return {
    parentName: r.parent_name, area: r.area, grade: r.grade, subject: r.subject,
    daysPerWeek: r.days_per_week, hoursPerDay: r.hours_per_day === null ? null : Number(r.hours_per_day),
    budgetPeriod: r.budget_period, budgetCents: r.budget_cents === null ? null : Number(r.budget_cents),
  }
}

function toLead(r: LeadRow, today: string): Lead {
  return {
    id: r.id, phone: r.phone, ...facts(r), source: r.source,
    schoolId: r.school_id, schoolName: r.schools?.name ?? null,
    campaignId: r.campaign_id, campaignName: r.campaigns?.name ?? null,
    status: r.status, callBackOn: r.call_back_on,
    callDue: r.status === 'call_back' && r.call_back_on !== null && r.call_back_on <= today,
    lostReason: r.lost_reason, notes: r.notes,
    clientId: r.client_id, jobPostId: r.job_post_id, createdAt: r.created_at,
    missingForJob: missingForJob(facts(r)),
  }
}

/** Who to ring first. */
function rank(l: Lead): number {
  if (l.callDue) return 0
  return { new: 1, call_back: 2, won: 3, lost: 4 }[l.status]
}

export async function loadLeads(): Promise<Leads> {
  await requireOperator()
  const rows = await allRows<LeadRow>((from, to) =>
    supabaseAdmin().from('leads').select(COLUMNS)
      .order('created_at', { ascending: false }).order('id').range(from, to))

  const today = addisToday()
  const leads = rows.map((r) => toLead(r, today)).sort(
    (a, b) =>
      rank(a) - rank(b) ||
      // The longest-waiting call first; everything else stays newest first.
      (a.status === 'call_back' ? a.callBackOn!.localeCompare(b.callBackOn!) : 0),
  )

  const counts: Leads['counts'] = { new: 0, call_back: 0, won: 0, lost: 0 }
  for (const l of leads) counts[l.status] += 1
  return { leads, counts }
}

export async function loadLead(id: number): Promise<Lead | null> {
  await requireOperator()
  const row = await leadRow(id)
  return row ? toLead(row, addisToday()) : null
}

/** The parent this number belongs to, who a new job will be attached to. */
export async function findParentByPhone(phone: string): Promise<KnownParent | null> {
  await requireOperator()
  if (!phoneKey(phone)) return null
  const db = supabaseAdmin()

  const { data: id, error } = await db.rpc('client_by_phone', { p_phone: phone })
  if (error) throw new Error(error.message)
  if (id === null) return null

  const [{ data: client }, { data: jobs }] = await Promise.all([
    db.from('clients').select('id, full_name, phone, area, telegram_id').eq('id', id).maybeSingle().throwOnError(),
    db.from('job_posts').select('id, subject, grade, area, status').eq('client_id', id)
      .order('created_at', { ascending: false }).limit(20).throwOnError(),
  ])
  if (!client) return null
  return {
    clientId: client.id, name: client.full_name, phone: client.phone, area: client.area,
    onTelegram: client.telegram_id !== null,
    jobs: (jobs ?? []).map((j) => ({ id: j.id, label: `${j.subject} · ${j.grade} · ${j.area}`, status: j.status })),
  }
}

async function leadRow(id: number): Promise<LeadRow | null> {
  const { data, error } = await supabaseAdmin().from('leads').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data as LeadRow | null
}

export type JobFromLead =
  | { ok: true; jobId: number; created: boolean }
  | { ok: false; error: string }

async function setting(key: string): Promise<unknown> {
  const { data } = await supabaseAdmin().from('settings').select('value').eq('key', key).maybeSingle().throwOnError()
  return data?.value
}

/**
 * One lead, one client, one draft job. The writing happens first because it may
 * call a model; the database function then does the rest under a lock, so a
 * second tap gets the first tap's job back.
 */
export async function makeJobFromLead(leadId: number, operatorId: string): Promise<JobFromLead> {
  const lead = await leadRow(leadId)
  if (!lead) return { ok: false, error: 'That lead was not found.' }
  if (lead.job_post_id) return { ok: true, jobId: lead.job_post_id, created: false }

  const commission = await setting('commission')
  const percent = Number((commission as { percent?: unknown } | null | undefined)?.percent ?? 20)

  const job = leadToJobFields(facts(lead), percent)
  if (!job.ok) return job

  const v = job.values
  const draft = await writePost(toAiFields(v))

  const { data, error } = await supabaseAdmin().rpc('lead_to_job', {
    p_lead_id: leadId,
    p_client_name: job.clientName,
    p_job: {
      subject: v.subject,
      grade: v.grade,
      area: v.area,
      days_per_week: v.daysPerWeek,
      hours_per_session: v.hoursPerSession ?? null,
      rate_amount: v.rateAmount,
      rate_period: v.ratePeriod,
      commission_percent: v.commissionPercent,
      body: draft.body,
      generated_by: draft.generatedBy,
      expires_at: await newExpiry(),
    },
    p_operator: operatorId,
  })
  if (error) return { ok: false, error: error.message }

  const row = (data as { job_post_id: number; created: boolean }[] | null)?.[0]
  if (!row) return { ok: false, error: 'That lead was not found.' }
  if (row.created) await numberThePost(row.job_post_id)
  return { ok: true, jobId: row.job_post_id, created: row.created }
}
