import { requireOperator } from '@/lib/auth/operator'
import { flyerConnectLink } from '@/lib/messaging/connect'
import { workerPay } from '@/lib/money/flyers'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import { flyerLink } from './flyer-link'
import { mapUrl } from './maps'
import { rejectReasonLabel } from './options'
import { resultOf, resultsBySchool, type CostRow, type LeadOutcome } from './results'
import type {
  Assignment, AssignmentStatus, Campaign, CampaignDetail, Marketing, School, SchoolFilters, Worker,
} from './types'

/**
 * What the Marketing pages read. Server only, operators only, and it only reads:
 * see actions.ts for writing and send.ts for anything that reaches a worker.
 */

const PHOTO_SECONDS = 60 * 10

// ---------------------------------------------------------------------------
// Rows as they come back, and what they become
// ---------------------------------------------------------------------------

type CampaignRow = {
  id: number; name: string; starts_on: string; ends_on: string | null
  flyers_per_school: number; pay_per_school_cents: number; status: 'active' | 'finished'
}

const ASSIGNMENT_COLUMNS =
  'id, campaign_id, school_id, worker_id, flyers_planned, planned_on, pay_cents, status, sent_at, ' +
  'submitted_at, photo_path, reject_reason, reviewed_at, paid_at, paid_ref, ' +
  'campaigns(name), schools(name, area, sub_city, lat, lng), flyer_workers(full_name)'

type AssignmentRow = {
  id: number; campaign_id: number; school_id: number; worker_id: number
  flyers_planned: number; planned_on: string; pay_cents: number; status: AssignmentStatus
  sent_at: string | null; submitted_at: string | null; photo_path: string | null
  reject_reason: string | null; reviewed_at: string | null; paid_at: string | null; paid_ref: string | null
  campaigns: { name: string }
  schools: { name: string; area: string | null; sub_city: string | null; lat: number | null; lng: number | null }
  flyer_workers: { full_name: string }
}

type PayRow = {
  school_id: number; campaign_id: number; worker_id: number
  status: AssignmentStatus; pay_cents: number; paid_at: string | null
}

function toCost(r: PayRow): CostRow {
  return {
    schoolId: r.school_id, campaignId: r.campaign_id,
    status: r.status, payCents: Number(r.pay_cents), paidAt: r.paid_at,
  }
}

function toCampaign(c: CampaignRow, rows: PayRow[], leads: LeadOutcome[]): Campaign {
  const counts: Campaign['counts'] = {
    planned: 0, sent: 0, submitted: 0, approved: 0, rejected: 0, cancelled: 0,
  }
  for (const r of rows) counts[r.status] += 1
  return {
    id: c.id, name: c.name, startsOn: c.starts_on, endsOn: c.ends_on,
    flyersPerSchool: c.flyers_per_school, payPerSchoolCents: Number(c.pay_per_school_cents),
    status: c.status, counts, result: resultOf(rows.map(toCost), leads),
  }
}

/** Signs every photo in one request. The bucket is private; these links die in ten minutes. */
async function toAssignments(rows: AssignmentRow[]): Promise<Assignment[]> {
  const paths = rows.flatMap((r) => (r.photo_path ? [r.photo_path] : []))
  const urls = new Map<string, string>()
  if (paths.length > 0) {
    const { data, error } = await supabaseAdmin().storage.from('cvs').createSignedUrls(paths, PHOTO_SECONDS)
    if (error) console.error('could not sign flyer photos', error.message)
    for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl)
  }

  return rows.map((r) => ({
    id: r.id,
    campaignId: r.campaign_id, campaignName: r.campaigns.name,
    schoolId: r.school_id, schoolName: r.schools.name,
    schoolArea: r.schools.area, schoolSubCity: r.schools.sub_city, mapUrl: mapUrl(r.schools),
    flyerLink: flyerLink(r.school_id, r.campaign_id),
    workerId: r.worker_id, workerName: r.flyer_workers.full_name,
    flyersPlanned: r.flyers_planned, plannedOn: r.planned_on, payCents: Number(r.pay_cents),
    status: r.status, sentAt: r.sent_at, submittedAt: r.submitted_at,
    photoUrl: r.photo_path ? urls.get(r.photo_path) ?? null : null,
    rejectReason: rejectReasonLabel(r.reject_reason),
    reviewedAt: r.reviewed_at, paidAt: r.paid_at, paidRef: r.paid_ref,
  }))
}

function payRows(campaignId?: number): Promise<PayRow[]> {
  return allRows<PayRow>((from, to) => {
    const q = supabaseAdmin()
      .from('flyer_assignments')
      .select('school_id, campaign_id, worker_id, status, pay_cents, paid_at')
    return (campaignId ? q.eq('campaign_id', campaignId) : q).order('id').range(from, to)
  })
}

async function leadOutcomes(campaignId?: number): Promise<LeadOutcome[]> {
  const rows = await allRows<{ school_id: number | null; campaign_id: number | null; status: string }>(
    (from, to) => {
      const q = supabaseAdmin().from('leads').select('school_id, campaign_id, status')
      return (campaignId ? q.eq('campaign_id', campaignId) : q).order('id').range(from, to)
    },
  )
  return rows.map((l) => ({ schoolId: l.school_id, campaignId: l.campaign_id, status: l.status }))
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

export async function loadMarketing(): Promise<Marketing> {
  await requireOperator()
  const db = supabaseAdmin()

  const [campaigns, pay, leads, review, schools, workers] = await Promise.all([
    allRows<CampaignRow>((from, to) =>
      db.from('campaigns').select('*').order('status').order('starts_on', { ascending: false })
        .order('id').range(from, to)),
    payRows(),
    leadOutcomes(),
    allRows<AssignmentRow>((from, to) =>
      db.from('flyer_assignments').select(ASSIGNMENT_COLUMNS).eq('status', 'submitted')
        .order('submitted_at').order('id').range(from, to)),
    allRows<{ id: number; name: string; sub_city: string | null }>((from, to) =>
      db.from('schools').select('id, name, sub_city').order('id').range(from, to)),
    listWorkers(),
  ])

  const byId = new Map(schools.map((s) => [s.id, s]))
  const schoolResults = [...resultsBySchool(pay.map(toCost), leads)]
    .filter(([, r]) => r.costCents > 0 || r.leads > 0)
    .map(([schoolId, r]) => ({
      ...r,
      schoolId,
      schoolName: byId.get(schoolId)?.name ?? '—',
      subCity: byId.get(schoolId)?.sub_city ?? null,
    }))
    .sort((a, b) => b.leads - a.leads || b.won - a.won || a.schoolName.localeCompare(b.schoolName))

  return {
    campaigns: campaigns.map((c) =>
      toCampaign(c, pay.filter((r) => r.campaign_id === c.id), leads.filter((l) => l.campaignId === c.id))),
    workers,
    toReview: await toAssignments(review),
    schoolResults,
  }
}

export async function loadCampaign(id: number): Promise<CampaignDetail | null> {
  await requireOperator()
  const db = supabaseAdmin()

  const { data: campaign, error } = await db.from('campaigns').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!campaign) return null

  const [rows, leads, { data: linked, error: linkedError }] = await Promise.all([
    allRows<AssignmentRow>((from, to) =>
      db.from('flyer_assignments').select(ASSIGNMENT_COLUMNS).eq('campaign_id', id)
        .order('planned_on').order('id').range(from, to)),
    leadOutcomes(id),
    db.from('flyer_workers').select('id').not('telegram_id', 'is', null),
  ])
  if (linkedError) throw new Error(linkedError.message)

  const linkedIds = new Set((linked ?? []).map((w) => w.id))
  const unsent = new Map<number, CampaignDetail['unsent'][number]>()
  for (const r of rows) {
    if (r.status !== 'planned') continue
    const u = unsent.get(r.worker_id) ?? {
      workerId: r.worker_id, workerName: r.flyer_workers.full_name,
      linked: linkedIds.has(r.worker_id), schools: 0,
    }
    u.schools += 1
    unsent.set(r.worker_id, u)
  }

  return {
    campaign: toCampaign(campaign as CampaignRow, rows, leads),
    assignments: await toAssignments(rows),
    unsent: [...unsent.values()],
  }
}

export async function listSchools(filters: SchoolFilters = {}): Promise<School[]> {
  await requireOperator()
  const db = supabaseAdmin()

  const [rows, taken] = await Promise.all([
    allRows<Record<string, unknown>>((from, to) => {
      let q = db.from('schools').select('*')
      if (!filters.includeInactive) q = q.eq('active', true)
      if (filters.subCity) q = q.eq('sub_city', filters.subCity)
      if (filters.feeBand) q = q.eq('fee_band', filters.feeBand)
      if (filters.priority) q = q.eq('priority', filters.priority)
      return q.order('priority', { ascending: false }).order('name').order('id').range(from, to)
    }),
    filters.freeInCampaign ? payRows(filters.freeInCampaign) : Promise.resolve([]),
  ])

  const busy = new Set(taken.filter((r) => r.status !== 'cancelled').map((r) => r.school_id))
  // Matched here rather than in the query: a typed comma or bracket is syntax
  // to PostgREST's `or`, and a few hundred schools cost nothing to look through.
  const q = filters.q?.trim().toLowerCase()

  return rows
    .map(toSchool)
    .filter((s) => !busy.has(s.id))
    .filter((s) => !q || [s.name, s.area, s.subCity].some((v) => v?.toLowerCase().includes(q)))
}

function toSchool(row: Record<string, unknown>): School {
  const s = row as {
    id: number; name: string; sub_city: string | null; area: string | null; levels: string | null
    curriculum: string | null; fee_band: School['feeBand']; fee_note: string | null; phone: string | null
    website: string | null; lat: number | null; lng: number | null; priority: number
    priority_reason: string | null; source_url: string | null; confidence: string | null
    notes: string | null; active: boolean
  }
  return {
    id: s.id, name: s.name, subCity: s.sub_city, area: s.area, levels: s.levels,
    curriculum: s.curriculum, feeBand: s.fee_band, feeNote: s.fee_note, phone: s.phone,
    website: s.website, lat: s.lat, lng: s.lng, priority: s.priority,
    priorityReason: s.priority_reason, sourceUrl: s.source_url, confidence: s.confidence,
    notes: s.notes, active: s.active, mapUrl: mapUrl(s),
  }
}

export async function listWorkers(): Promise<Worker[]> {
  await requireOperator()

  const [{ data: workers, error }, pay] = await Promise.all([
    supabaseAdmin()
      .from('flyer_workers')
      .select('id, full_name, phone, telegram_id, invite_token, active')
      .order('active', { ascending: false }).order('full_name').order('id'),
    payRows(),
  ])
  if (error) throw new Error(error.message)

  const needsLink = (workers ?? []).some((w) => w.active && w.telegram_id === null)
  const username = needsLink ? await botUsername() : null

  return (workers ?? []).map((w) => ({
    id: w.id,
    fullName: w.full_name,
    phone: w.phone,
    active: w.active,
    linked: w.telegram_id !== null,
    inviteLink:
      username && w.active && w.telegram_id === null ? flyerConnectLink(username, w.invite_token) : null,
    pay: workerPay(pay.filter((r) => r.worker_id === w.id).map(toCost)),
  }))
}

async function botUsername(): Promise<string | null> {
  try {
    const { getBot } = await import('@/lib/bot/bot')
    return (await getBot()).botInfo.username
  } catch (err) {
    console.error('could not read the bot name', err instanceof Error ? err.message : err)
    return null
  }
}
