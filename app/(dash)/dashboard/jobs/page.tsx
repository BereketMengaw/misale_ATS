import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import { describeSchedule, type Schedule } from '@/lib/placements/schedule'
import { genderExcluded } from '@/lib/scoring/rank'
import { formatEtb } from '@/lib/money/commission'
import { CLOSE_REASONS } from '@/lib/placements/options'
import { rateSuffix } from '@/lib/ui/labels'
import { HireButton } from '@/components/jobs/hire-button'
import { Button } from '@/components/ui/button'
import {
  ActionForm,
  Badge,
  Card,
  EmptyState,
  ErrorNote,
  LinkButton,
  PageHeader,
  PageShell,
  Row,
  Rows,
  Tabs,
} from '@/components/ui'
import { inputClass } from '@/components/ui/styles'
import { presentTop } from './actions'

export const dynamic = 'force-dynamic'

type Phase = 'draft' | 'live' | 'filled' | 'closed'

type JobRow = {
  id: number
  subject: string
  grade: string
  area: string
  daysPerWeek: number
  rate: string
  status: string
  approvedAt: string | null
  createdAt: string
  generatedBy: string
  clientName: string | null
  tutorName: string | null
  ended: boolean
  outOfDays: boolean
  closeReason: string | null
  schedule: Schedule | null
  applicants: number
  asked: number
  eligible: number
  notReached: number
  barred: string | null
  accepted: { applicationId: number; name: string } | null
  phase: Phase
}

const PHASES: { key: Phase; label: string; note: string }[] = [
  { key: 'draft', label: 'Draft', note: 'not visible to anyone' },
  { key: 'live', label: 'Live', note: 'taking applications' },
  // The key stays 'filled' — it is a URL parameter, and /dashboard/placements
  // redirects to it. Only the word on screen changes.
  { key: 'filled', label: 'Tutor assigned', note: 'placements' },
  { key: 'closed', label: 'Closed', note: 'nobody was hired' },
]

function ageInDays(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

type AppRow = {
  id: number; job_post_id: number; status: string; not_reached_at: string | null
  candidates: { full_name: string | null; gender: string | null } | null
}
type PlacementRow = {
  job_post_id: number; status: string; schedule: Schedule | null
  candidates: { full_name: string | null } | null
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; phase?: string }>
}) {
  await requireOperator()
  const { q = '', phase } = await searchParams
  const db = supabaseAdmin()

  // Without the jobs or their applicants, every button below would be a guess.
  const { data: jobs } = await db
    .from('job_posts')
    .select(
      'id, subject, grade, area, days_per_week, rate_amount, rate_period, status, approved_at, created_at, expires_at, close_reason, generated_by, gender_pref, clients(full_name)',
    )
    .order('created_at', { ascending: false })
    .throwOnError()

  const ids = (jobs ?? []).map((j) => j.id)

  // Every row: a thousand applications in, the counts would quietly stop growing.
  const [apps, placements] = ids.length
    ? await Promise.all([
        allRows<AppRow>((a, b) => db.from('applications').select('id, job_post_id, status, not_reached_at, candidates(full_name, gender)').in('job_post_id', ids).order('id').range(a, b)),
        allRows<PlacementRow>((a, b) => db.from('placements').select('job_post_id, status, schedule, candidates(full_name)').in('job_post_id', ids).order('id').range(a, b)),
      ])
    : [[], []]

  const prefByJob = new Map((jobs ?? []).map((j) => [j.id, j.gender_pref as string | null]))

  type Bucket = {
    total: number
    asked: number
    eligible: number
    /** Picked, but Telegram could not deliver the question. */
    notReached: number
    barred: string | null
    accepted: { applicationId: number; name: string } | null
  }

  const counts = new Map<number, Bucket>()
  for (const a of apps) {
    const bucket: Bucket =
      counts.get(a.job_post_id) ?? { total: 0, asked: 0, eligible: 0, notReached: 0, barred: null, accepted: null }
    const c = a.candidates
    bucket.total += 1

    if (a.not_reached_at && ['applied', 'shortlisted'].includes(a.status)) {
      bucket.notReached += 1
    } else if (['shortlisted', 'presented', 'commission_agreed', 'hired'].includes(a.status)) {
      bucket.asked += 1
    } else {
      // Only applicants the job's own preference allows can actually be asked.
      const barred = genderExcluded(prefByJob.get(a.job_post_id), c?.gender ?? null)
      if (barred) bucket.barred = barred
      else bucket.eligible += 1
    }

    if (a.status === 'commission_agreed' && !bucket.accepted) {
      bucket.accepted = { applicationId: a.id, name: c?.full_name ?? 'the tutor' }
    }
    counts.set(a.job_post_id, bucket)
  }

  const placementByJob = new Map(
    placements.map((p) => [
      p.job_post_id,
      {
        tutor: p.candidates?.full_name ?? null,
        schedule: p.schedule,
        ended: p.status === 'ended',
      },
    ]),
  )

  const rows: JobRow[] = (jobs ?? []).map((j) => {
    const bucket = counts.get(j.id) ?? { total: 0, asked: 0, eligible: 0, notReached: 0, barred: null, accepted: null }
    const placement = placementByJob.get(j.id)
    const client = j.clients as unknown as { full_name: string } | null
    return {
      id: j.id,
      subject: j.subject,
      grade: j.grade,
      area: j.area,
      daysPerWeek: j.days_per_week,
      rate: `${formatEtb(Math.round(Number(j.rate_amount) * 100))} ETB${rateSuffix(j.rate_period)}`,
      status: j.status,
      approvedAt: j.approved_at,
      createdAt: j.created_at,
      generatedBy: j.generated_by,
      clientName: client?.full_name ?? null,
      tutorName: placement?.tutor ?? null,
      ended: placement?.ended ?? false,
      outOfDays: j.status === 'open' && j.expires_at !== null && new Date(j.expires_at) < new Date(),
      closeReason: CLOSE_REASONS.find((r) => r.value === j.close_reason)?.label ?? null,
      schedule: placement?.schedule ?? null,
      applicants: bucket.total,
      asked: bucket.asked,
      eligible: bucket.eligible,
      notReached: bucket.notReached,
      barred: bucket.barred,
      accepted: bucket.accepted,
      phase: j.status === 'open' ? 'live' : j.status === 'draft' ? 'draft' : j.status === 'closed_filled' ? 'filled' : 'closed',
    }
  })

  const needle = q.trim().toLowerCase()
  const matching = needle
    ? rows.filter((r) =>
        [r.subject, r.grade, r.area, r.clientName, r.tutorName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : rows

  const visible = PHASES.filter((p) => !phase || p.key === phase)

  return (
    <PageShell>
      <PageHeader
        title="Jobs"
        subtitle={`${rows.length} job${rows.length === 1 ? '' : 's'}, grouped by where they are.`}
        action={<LinkButton href="/dashboard/jobs/new">New job</LinkButton>}
      />

      <div className="space-y-3">
        <form className="flex max-w-md gap-2" role="search">
          {phase && <input type="hidden" name="phase" value={phase} />}
          <input
            name="q"
            defaultValue={q}
            aria-label="Search jobs"
            placeholder="Search subject, area or parent"
            className={inputClass}
          />
          <Button variant="secondary">Search</Button>
        </form>

        <Tabs
          label="Jobs by stage"
          items={[
            { href: q ? `/dashboard/jobs?q=${encodeURIComponent(q)}` : '/dashboard/jobs', label: 'All', active: !phase, count: rows.length },
            ...PHASES.map((p) => ({
              href: `/dashboard/jobs?phase=${p.key}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
              label: p.label,
              active: phase === p.key,
              count: rows.filter((r) => r.phase === p.key).length,
            })),
          ]}
        />
      </div>

      {rows.length === 0 && (
        <EmptyState action={<LinkButton href="/dashboard/leads" variant="next">Go to Leads</LinkButton>}>
          No jobs yet. The easy way to make one is from a parent&rsquo;s call: open the lead and tap
          &ldquo;Make the job&rdquo;.
        </EmptyState>
      )}

      {rows.length > 0 && matching.length === 0 && (
        <EmptyState action={<LinkButton href="/dashboard/jobs" variant="secondary">Clear the search</LinkButton>}>
          Nothing matches &ldquo;{q}&rdquo;.
        </EmptyState>
      )}

      {rows.length > 0 && matching.length > 0 && visible.every((p) => matching.every((r) => r.phase !== p.key)) && (
        <EmptyState action={<LinkButton href="/dashboard/jobs" variant="secondary">Show all jobs</LinkButton>}>
          {phase === 'filled' ? 'No placements yet. One starts when you hire a tutor for a live job.' : 'No jobs at this stage.'}
        </EmptyState>
      )}

      {visible.map((p) => {
        const group = matching.filter((r) => r.phase === p.key)
        if (group.length === 0) return null
        return (
          <section key={p.key}>
            <h2 className="mb-2 font-display text-xl font-bold">
              {p.label}{' '}
              <span className="font-sans text-sm font-semibold text-neutral-600">{group.length} · {p.note}</span>
            </h2>
            <Card>
              <Rows>
                {group.map((job) => (
                  <JobLine key={job.id} job={job} />
                ))}
              </Rows>
            </Card>
          </section>
        )
      })}
    </PageShell>
  )
}

/**
 * One job, and what it is waiting for. The nudge belongs in the list: a job
 * that needs a shortlist should say so before it is opened, not after.
 */
function JobLine({ job }: { job: JobRow }) {
  return (
    <Row>
      <div className="min-w-0 grow">
        <p className="font-semibold">
          <Link href={`/dashboard/jobs/${job.id}`} className="hover:underline hover:underline-offset-2">
            {job.subject} · {job.grade}
          </Link>
          {job.phase === 'filled' && (job.tutorName || job.clientName) && (
            <span className="ml-2 font-normal text-neutral-600">
              {job.tutorName ?? 'Tutor'} &rarr; {job.clientName ?? 'no parent'}
            </span>
          )}
        </p>
        <p className="mt-0.5 text-sm text-neutral-600">{summarise(job)}</p>
      </div>
      <Signal job={job} />
    </Row>
  )
}

function summarise(job: JobRow): string {
  const base = `${job.area} · ${job.daysPerWeek}×/week · ${job.rate}`
  if (job.phase === 'filled') return `${base} · ${describeSchedule(job.schedule)}`
  if (job.phase === 'closed') return [base, job.closeReason].filter(Boolean).join(' · ')
  if (job.phase === 'draft') {
    return job.approvedAt ? base : `${base} · written by ${job.generatedBy}`
  }
  if (job.applicants === 0) return `${base} · nobody has applied · posted ${ageInDays(job.createdAt)} days ago`
  if (job.asked === 0 && job.eligible === 0) {
    return `${base} · ${job.applicants} applied · ${job.barred ?? 'none eligible'}`
  }
  return `${base} · ${job.applicants} applied · ${job.asked === 0 ? 'nobody asked' : `${job.asked} asked`}`
}

/** The badge says what state it is in; the button, if any, is the way out of it. */
function Signal({ job }: { job: JobRow }) {
  if (job.phase === 'draft') {
    return job.approvedAt ? (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="green">Approved</Badge>
        <LinkButton href={`/dashboard/jobs/${job.id}#publishing`} size="sm">
          Publish
        </LinkButton>
      </div>
    ) : (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge>Draft</Badge>
        <LinkButton href={`/dashboard/jobs/${job.id}`} variant="secondary" size="sm">
          Review
        </LinkButton>
      </div>
    )
  }

  if (job.phase === 'filled') {
    return <div className="shrink-0">{job.ended ? <Badge tone="faded">Ended</Badge> : <Badge tone="solid-green">Running</Badge>}</div>
  }

  if (job.phase === 'closed') return <div className="shrink-0"><Badge tone="faded">{job.status === 'expired' ? 'Expired' : 'Closed'}</Badge></div>

  if (job.outOfDays && !job.accepted) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="amber">Out of days</Badge>
        <LinkButton href={`/dashboard/jobs/${job.id}`} variant="secondary" size="sm">Open</LinkButton>
      </div>
    )
  }

  if (job.accepted) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="green">Ready to hire</Badge>
        <HireButton applicationId={job.accepted.applicationId} variant="success" size="sm" />
      </div>
    )
  }

  if (job.notReached > 0 && job.asked === 0) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="amber">{job.notReached} not reached</Badge>
        <LinkButton href={`/dashboard/jobs/${job.id}#applicants`} variant="secondary" size="sm">Open</LinkButton>
      </div>
    )
  }

  if (job.applicants > 0 && job.asked === 0 && job.eligible === 0) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="amber">Nobody you can ask</Badge>
        <LinkButton href={`/dashboard/jobs/${job.id}`} variant="secondary" size="sm">
          Review
        </LinkButton>
      </div>
    )
  }

  if (job.eligible > 0 && job.asked === 0) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="blue">Needs a shortlist</Badge>
        <ActionForm action={presentTop} fields={{ id: job.id, size: Math.min(3, job.eligible) }} keep askAgainJob={job.id}>
          <Button
            variant="primary"
            size="sm"
            pendingLabel="Asking…"
            confirm={`Message ${Math.min(3, job.eligible)} tutor(s) about this job? Open the job first to read the terms. This cannot be unsent.`}
          >
            Ask top {Math.min(3, job.eligible)}
          </Button>
        </ActionForm>
      </div>
    )
  }

  if (job.applicants === 0 && ageInDays(job.createdAt) >= 7) {
    return (
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Badge tone="amber">Going quiet</Badge>
        <LinkButton href={`/dashboard/jobs/${job.id}#pool`} variant="secondary" size="sm">
          Try the pool
        </LinkButton>
      </div>
    )
  }

  return <span className="text-sm text-neutral-600">Nothing to do</span>
}
