import { cache } from 'react'
import { requireOperator } from '@/lib/auth/operator'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { isOverdue } from '@/lib/money/invoice'
import { formatEtb } from '@/lib/money/commission'
import { offerTerms } from '@/lib/ui/labels'
import { genderExcluded } from '@/lib/scoring/rank'
import { openQuitNotices } from '@/lib/notices/service'
import { allRows } from '@/lib/supabase/rows'
import { failedPosts } from '@/lib/telegram/publish'
import { loadAgencyDecisions, type AgencyDecision } from './agency'
import { jobState, type JobTally } from './job-state'
import { collectSources } from './sources'

/**
 * What is waiting on the operator, gathered from wherever it happens to live.
 *
 * Before this, every one of these sat inside a record you had to open to find:
 * a tutor who accepted was three clicks deep in a job, and a message waiting
 * to be sent was below the fold on the money page. The work is the same; the
 * finding of it is what changed.
 */

export type Sendable = {
  id: number
  recipient: string
  phone: string | null
  body: string
  purpose: string
  /** Set when the message is a chase, so the row can say how late it is. */
  lateBy: number | null
}

export type Decision =
  | { kind: 'hire'; key: string; title: string; detail: string; jobId: number; applicationId: number; firstName: string }
  | { kind: 'present'; key: string; title: string; detail: string; jobId: number; size: number; terms: string }
  | { kind: 'blocked'; key: string; title: string; detail: string; jobId: number }
  | { kind: 'publish'; key: string; title: string; detail: string; jobId: number }
  /**
   * `unsure`: Telegram never answered, so it may be there. Offer "send again"
   * (retryPost with `attempt`) and "it is there" (markPostThere).
   */
  | { kind: 'post-failed'; key: string; title: string; detail: string; jobId: number; channelId: number; channel: string; reason: string; unsure: boolean; attempt: string | null }
  | { kind: 'chase'; key: string; title: string; detail: string; invoiceId: number; late: boolean }
  | { kind: 'prepay'; key: string; title: string; detail: string; prepaymentId: number; late: boolean }
  | { kind: 'quit'; key: string; title: string; detail: string; noticeId: number; said: string; phone: string | null; placementId: number | null; jobId: number | null; ended: boolean }
  | { kind: 'nobody-said-yes'; key: string; title: string; detail: string; jobId: number; size: number; terms: string }
  | { kind: 'no-applicants'; key: string; title: string; detail: string; jobId: number }
  | { kind: 'expired-job'; key: string; title: string; detail: string; jobId: number }
  | { kind: 'draft-job'; key: string; title: string; detail: string; jobId: number }
  | AgencyDecision

export type Today = {
  sendables: Sendable[]
  decisions: Decision[]
  /** The quiet line: what is running while nothing needs doing. */
  running: { liveJobs: number; poolSize: number; placements: number }
  /** What could not be loaded, one plain sentence each. Empty when all of it did. */
  problems: string[]
  /** The same sentences as one line, or null. */
  error: string | null
}

function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 86_400_000)
}

type JobLine = { id: number; subject: string; grade: string; area: string }
type OpenJob = JobLine & {
  created_at: string; gender_pref: string; rate_amount: number; rate_period: string
  commission_percent: number; expires_at: string | null
}
type OutboxRow = {
  id: number; recipient: string; phone: string | null; body: string; purpose: string; invoice_id: number | null
}
type UnpaidRow = {
  id: number; reference: string; due_on: string; paid_at: string | null; status: string
  gross_cents: number; part_month: boolean; clients: { full_name: string } | null
}
type OwingRow = {
  id: number; reference: string; amount_cents: number; due_on: string; notified_at: string | null
  paid_at: string | null; candidates: { full_name: string | null } | null
}

const line = (job: Omit<JobLine, 'id'>) => `${job.subject} · ${job.grade} · ${job.area}`

/**
 * Cached per request so the nav badge and the page itself cost one round of
 * queries between them, not two.
 *
 * Every source is read on its own. One that fails is named in `problems` and the
 * rest still shows: an empty Today must only ever mean there is nothing to do.
 */
export const loadToday = cache(async function loadToday(): Promise<Today> {
  await requireOperator()
  const now = new Date()
  const { load, problems } = collectSources()

  const [desk, notices, accepted, live, drafts, broken, outbox, unpaid, prepayments, totals] = await Promise.all([
    loadAgencyDecisions(),
    load('tutors who are stopping', openQuitNotices, []),
    load('tutors who accepted', loadAccepted, []),
    load('live jobs', () => loadLiveJobs(now, load), { count: 0, decisions: [] }),
    load('draft jobs', () => loadDrafts(now), []),
    load('channel posts that failed', failedPosts, []),
    load('messages to send', () => allRows<OutboxRow>((from, to) =>
      supabaseAdmin().from('outbox').select('id, recipient, phone, body, purpose, invoice_id')
        .eq('status', 'pending').order('created_at').order('id').range(from, to)), []),
    load('unpaid invoices', () => allRows<UnpaidRow>((from, to) =>
      supabaseAdmin().from('invoices')
        .select('id, reference, due_on, paid_at, status, gross_cents, part_month, clients(full_name)')
        .in('status', ['draft', 'sent']).order('id').range(from, to)), []),
    load('tutor pre-payments', () => loadPrepayments(now), []),
    load('the totals', loadTotals, { poolSize: 0, placements: 0 }),
  ])
  problems.push(...desk.problems)

  return {
    sendables: toSendables(outbox, unpaid, now),
    decisions: [
      // A family about to lose their tutor outranks everything else here: every
      // other row on Today can wait a day, and this one cannot. Oldest first.
      ...notices.reverse().map((notice): Decision => ({
        kind: 'quit',
        key: `quit-${notice.id}`,
        title: `${notice.tutorName ?? 'A tutor'} says they are stopping`,
        detail: notice.job ?? 'placement unknown',
        noticeId: notice.id,
        said: notice.message,
        phone: notice.tutorPhone,
        placementId: notice.placementId,
        jobId: notice.jobId,
        ended: notice.ended,
      })),
      ...desk.calls,
      ...accepted,
      ...live.decisions,
      ...broken.map((p): Decision => ({
        kind: 'post-failed', key: `post-${p.publicationId}`,
        title: p.state === 'unknown' ? `Check the post in ${p.channel}` : `The post did not reach ${p.channel}`,
        detail: line(p.job), jobId: p.jobId, channelId: p.channelId, channel: p.channel,
        reason: p.reason!, unsure: p.state === 'unknown', attempt: p.attempt,
      })),
      // A post that failed has its own row. "Publish it" as well would be a dead end.
      ...drafts.filter((d) => d.kind !== 'publish' || !broken.some((p) => p.jobId === d.jobId)),
      ...toChases(outbox, unpaid, now),
      ...prepayments,
      ...desk.rest,
    ],
    running: { liveJobs: live.count, ...totals },
    problems,
    error: problems.length > 0 ? problems.join(' ') : null,
  }
})

async function loadTotals(): Promise<{ poolSize: number; placements: number }> {
  const db = supabaseAdmin()
  const [pool, placements] = await Promise.all([
    db.from('candidates').select('id', { count: 'exact', head: true }).eq('status', 'active').throwOnError(),
    db.from('placements').select('id', { count: 'exact', head: true })
      .in('status', ['scheduled', 'active']).throwOnError(),
  ])
  return { poolSize: pool.count ?? 0, placements: placements.count ?? 0 }
}

/** Someone accepted the commission. Nothing moves until he hires them. */
async function loadAccepted(): Promise<Decision[]> {
  // The foreign key is named because job_posts also points back at applications.
  // Unnamed, the query is refused and every accepted tutor disappears.
  const rows = await allRows<{
    id: number; candidates: { full_name: string | null } | null; job_posts: JobLine & { status: string }
  }>((from, to) =>
    supabaseAdmin()
      .from('applications')
      .select('id, candidates(full_name), job_posts!applications_job_post_id_fkey(id, subject, grade, area, status)')
      .eq('status', 'commission_agreed').order('id').range(from, to))

  return rows.filter((a) => a.job_posts.status === 'open').map((a) => {
    const name = a.candidates?.full_name ?? 'A tutor'
    return {
      kind: 'hire', key: `hire-${a.id}`, title: `${name} accepted the commission`, detail: line(a.job_posts),
      jobId: a.job_posts.id, applicationId: a.id, firstName: name.split(' ')[0],
    }
  })
}

/** Where each live job is stuck, if it is. */
async function loadLiveJobs(
  now: Date,
  load: ReturnType<typeof collectSources>['load'],
): Promise<{ count: number; decisions: Decision[] }> {
  const db = supabaseAdmin()
  const jobs = await allRows<OpenJob>((from, to) =>
    db.from('job_posts')
      .select('id, subject, grade, area, created_at, gender_pref, rate_amount, rate_period, commission_percent, expires_at')
      .eq('status', 'open').order('id').range(from, to))
  if (jobs.length === 0) return { count: 0, decisions: [] }

  const ids = jobs.map((j) => j.id)
  // Together, because a job judged on half of this would be judged wrong.
  const facts = await load('applicants', () => Promise.all([
    allRows<{ job_post_id: number; status: string; not_reached_at: string | null; candidates: { gender: string | null } | null }>(
      (from, to) =>
        db.from('applications').select('id, job_post_id, status, not_reached_at, candidates(gender)')
          .in('job_post_id', ids).order('id').range(from, to)),
    allRows<{ job_post_id: number; created_at: string }>((from, to) =>
      db.from('presentation_batches').select('job_post_id, created_at')
        .in('job_post_id', ids).order('id').range(from, to)),
    allRows<{ job_post_id: number; posted_at: string }>((from, to) =>
      db.from('post_publications').select('job_post_id, posted_at')
        .in('job_post_id', ids).not('posted_at', 'is', null)
        .order('posted_at').order('id').range(from, to)),
  ]), null)

  const decisions: Decision[] = []
  if (!facts) return { count: jobs.length, decisions }
  const [apps, batches, posts] = facts

  for (const job of jobs) {
    // `eligible` is the count that matters. Counting everyone who applied
    // offered "Ask top 1" on a job whose only applicant its own gender
    // preference bars — a button that could not do anything, and did not say so.
    const tally: JobTally = {
      total: 0, eligible: 0, asked: 0, declined: 0, accepted: 0,
      // Both lists are oldest first: the latest time asked, the first time posted.
      lastAskedAt: batches.filter((b) => b.job_post_id === job.id).at(-1)?.created_at ?? null,
      postedAt: posts.find((p) => p.job_post_id === job.id)?.posted_at ?? job.created_at,
      expiresAt: job.expires_at,
    }
    let barredBy: string | null = null
    let unreached = 0
    for (const app of apps) {
      if (app.job_post_id !== job.id) continue
      tally.total += 1
      if (['commission_agreed', 'hired'].includes(app.status)) tally.accepted += 1
      // Telegram did not deliver it, so they were not asked.
      else if (app.not_reached_at) unreached += 1
      else if (['shortlisted', 'presented'].includes(app.status)) tally.asked += 1
      // On a live job, the only way to be rejected is to decline.
      else if (app.status === 'rejected') tally.declined += 1
      else {
        const barred = genderExcluded(job.gender_pref, app.candidates?.gender ?? null)
        if (barred) barredBy = barred
        else if (app.status === 'applied') tally.eligible += 1
      }
    }

    const state = jobState(tally, now)
    if (!state) continue

    const where = `${job.subject} · ${job.grade} · ${job.area}`
    const age = daysBetween(new Date(tally.postedAt), now)
    const posted = `posted ${age} day${age === 1 ? '' : 's'} ago`
    const size = Math.min(3, tally.eligible)
    const terms = offerTerms(Number(job.rate_amount), job.rate_period, Number(job.commission_percent)).sentence
    const missed = unreached > 0 ? `${unreached} could not be reached on Telegram` : null
    const base = { key: `${state}-${job.id}`, jobId: job.id }

    if (state === 'present') {
      decisions.push({
        ...base, kind: state, size, terms,
        title: `${tally.eligible} applicant${tally.eligible === 1 ? '' : 's'}, nobody asked yet`,
        detail: `${where} · ${posted}`,
      })
    } else if (state === 'blocked') {
      decisions.push({
        ...base, kind: state,
        title: `${tally.total} applicant${tally.total === 1 ? '' : 's'}, but ${tally.total === 1 ? 'none' : 'nobody'} you can ask`,
        detail: `${where} · ${[missed, barredBy].filter(Boolean).join(' · ') || 'nobody is eligible'}`,
      })
    } else if (state === 'nobody-said-yes') {
      decisions.push({
        ...base, kind: state, size, terms,
        title: 'Nobody has said yes',
        detail: `${where} · ${tally.declined} declined, ${tally.asked} no answer · ${missed ? `${missed} · ` : ''}${size > 0 ? `${tally.eligible} more to ask` : 'nobody left to ask'}`,
      })
    } else if (state === 'no-applicants') {
      decisions.push({ ...base, kind: state, title: 'Nobody has applied', detail: `${where} · ${posted}` })
    } else {
      decisions.push({
        ...base, kind: state,
        title: 'This job has run out of days',
        detail: `${where} · tutors cannot apply to it any more`,
      })
    }
  }
  return { count: jobs.length, decisions }
}

/** Not approved yet, or approved and then forgotten. A post nobody can see hires nobody. */
async function loadDrafts(now: Date): Promise<Decision[]> {
  const drafts = await allRows<JobLine & { approved_at: string | null }>((from, to) =>
    supabaseAdmin().from('job_posts').select('id, subject, grade, area, approved_at')
      .eq('status', 'draft').order('id').range(from, to))

  const decisions: Decision[] = []
  for (const job of drafts) {
    if (!job.approved_at) {
      decisions.push({
        kind: 'draft-job', key: `draft-${job.id}`, title: 'A draft job is waiting',
        detail: `${job.subject} · ${job.grade} · ${job.area}`, jobId: job.id,
      })
      continue
    }
    const age = daysBetween(new Date(job.approved_at), now)
    decisions.push({
      kind: 'publish',
      key: `publish-${job.id}`,
      title: age > 0 ? `Approved ${age} day${age === 1 ? '' : 's'} ago, still not published` : 'Approved, not published yet',
      detail: `${job.subject} · ${job.grade} · ${job.area}`,
      jobId: job.id,
    })
  }
  return decisions
}

/** Money that has not arrived. A chase already queued is not a decision. */
function toChases(outbox: OutboxRow[], unpaid: UnpaidRow[], now: Date): Decision[] {
  const decisions: Decision[] = []
  const queuedChases = new Set(
    outbox.filter((m) => m.invoice_id).map((m) => Number(m.invoice_id)),
  )
  for (const inv of unpaid) {
    if (queuedChases.has(Number(inv.id))) continue
    const due = new Date(`${inv.due_on}T00:00:00Z`)
    const late = isOverdue(due, inv.paid_at ? new Date(inv.paid_at) : null, now)
    if (!late && inv.status !== 'draft') continue
    const lateBy = daysBetween(due, now)
    decisions.push({
      kind: 'chase',
      key: `chase-${inv.id}`,
      title: late
        ? `${inv.reference} went past its due date`
        : `${inv.reference} has not been sent`,
      detail: `${inv.clients?.full_name ?? 'Parent'} · ${formatEtb(Number(inv.gross_cents))} ETB${late ? ` · ${lateBy} day${lateBy === 1 ? '' : 's'} late` : ` · due ${inv.due_on}`}${inv.part_month && inv.status === 'draft' ? ' · not a whole month, check it first' : ''}`,
      invoiceId: inv.id,
      late,
    })
  }
  return decisions
}

/**
 * The tutor's pre-payment: not asked for yet, or asked and now late. Never both,
 * and never a row for one that is simply not due yet. Without it the operator
 * only finds a late one by remembering to open the Money page.
 */
async function loadPrepayments(now: Date): Promise<Decision[]> {
  const owing = await allRows<OwingRow>((from, to) =>
    supabaseAdmin().from('prepayments')
      .select('id, reference, amount_cents, due_on, notified_at, paid_at, candidates(full_name)')
      .eq('status', 'due').order('id').range(from, to))

  const decisions: Decision[] = []
  for (const pre of owing) {
    const due = new Date(`${pre.due_on}T00:00:00Z`)
    const notified = Boolean(pre.notified_at)
    const late = isOverdue(due, pre.paid_at ? new Date(pre.paid_at) : null, now)

    // Asked for, still inside its two weeks. Nothing to do but wait.
    if (notified && !late) continue

    const tutor = pre.candidates
    const lateBy = daysBetween(due, now)
    const money = `${formatEtb(Number(pre.amount_cents))} ETB`

    decisions.push({
      kind: 'prepay',
      key: `prepay-${pre.id}`,
      // Nobody is late for a payment they were never asked for, and the
      // operator should see which of the two this is at a glance.
      title: notified
        ? `${pre.reference} pre-payment is late`
        : `${tutor?.full_name ?? 'A tutor'} has not been asked for their pre-payment`,
      detail: notified
        ? `${tutor?.full_name ?? 'Tutor'} · ${money} · ${lateBy} day${lateBy === 1 ? '' : 's'} late`
        : `${money} · due ${pre.due_on}`,
      prepaymentId: pre.id,
      late: notified && late,
    })
  }
  return decisions
}

function toSendables(outbox: OutboxRow[], unpaid: UnpaidRow[], now: Date): Sendable[] {
  const invoiceById = new Map(unpaid.map((i) => [Number(i.id), i]))
  return outbox.map((m) => {
    const inv = m.invoice_id ? invoiceById.get(Number(m.invoice_id)) : undefined
    const lateBy =
      inv && m.purpose === 'overdue' ? daysBetween(new Date(`${inv.due_on}T00:00:00Z`), now) : null
    return {
      id: m.id,
      recipient: m.recipient,
      phone: m.phone,
      body: m.body,
      purpose: m.purpose,
      lateBy: lateBy && lateBy > 0 ? lateBy : null,
    }
  })
}

/** What the nav badge counts: everything on Today. */
export async function todayCount(): Promise<number> {
  const today = await loadToday()
  return today.sendables.length + today.decisions.length
}
