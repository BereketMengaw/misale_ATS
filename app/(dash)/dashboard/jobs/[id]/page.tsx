import { requireOperator } from '@/lib/auth/operator'
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { applicantsFor } from '@/lib/scoring/board'
import { previewPool } from '@/lib/talent/service'
import { channelPosts } from '@/lib/telegram/publish'
import type { PublicationState } from '@/lib/telegram/publication-state'
import { formatEtb, prepaymentCents, split } from '@/lib/money/commission'
import { jobLabel, rateSuffix } from '@/lib/ui/labels'
import { addisToday } from '@/lib/plan/week'
import { CLOSE_REASONS } from '@/lib/placements/options'
import { ApproveAndPost, CloseJobForm } from '@/components/jobs/closing'
import { extendJob, regenerateJob, saveBody, setApproval } from '../actions'
import { ActionForm, Badge, Card, LinkButton, PageHeader, PageShell } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/styles'
import { Phase, Stepper, type PhaseState } from './phase'
import { PublishPanel } from './publish-panel'
import { TalentPanel } from './talent-panel'
import { Applicants } from './applicants'
import { ClientPanel } from './client-panel'
import { PlacementPanel } from './placement-panel'

export const dynamic = 'force-dynamic'

/**
 * A job, shown as the sequence it actually is.
 *
 * The old page rendered all eight panels at once, in an order that contradicted
 * the work: Publishing sat below Applicants, though nothing can apply until it
 * is published, and the Parent form sat at the top though it is only needed at
 * hire time. Here each step collapses once it is done, and only the step he is
 * on is open.
 */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOperator()
  const { id } = await params
  const jobId = Number(id)
  if (!Number.isInteger(jobId)) notFound()

  const db = supabaseAdmin()

  const { data: job } = await db
    .from('job_posts')
    .select('*, clients(id, full_name, phone, telegram_id)')
    .eq('id', jobId)
    .maybeSingle()
    .throwOnError()

  if (!job) notFound()

  // All of it or none: without the posts already made, this page would offer to post again.
  const [{ data: publications }, posts, { data: channels }, applicants, { data: matches }, { data: placement }] =
    await Promise.all([
      db
        .from('post_publications')
        .select('id, channel_id, method, posted_at, apply_count, error, channels(title)')
        .eq('job_post_id', jobId).throwOnError(),
      channelPosts(jobId),
      db.from('channels').select('id, title, kind').eq('active', true).order('id').throwOnError(),
      applicantsFor(jobId),
      db
        .from('talent_matches')
        .select('candidate_id, score, sent_at, applied_at, error, candidates(full_name)')
        .eq('job_post_id', jobId)
        .order('score', { ascending: false }).throwOnError(),
      db
        .from('placements')
        .select('id, status, schedule, starts_on, ends_on, rate_amount, commission_percent, client_id, ended_reason, contacts_released_at, candidates(id, full_name, phone), clients(full_name, phone)')
        .eq('job_post_id', jobId)
        .maybeSingle()
        .throwOnError(),
    ])

  const { data: replacement } = placement
    ? await db.from('job_posts').select('id').eq('replaces_placement_id', placement.id).maybeSingle().throwOnError()
    : { data: null }

  const client = (job.clients as unknown as { id: number; full_name: string; phone: string | null; telegram_id: number | null } | null) ?? null
  const pubs = publications ?? []
  const sent = matches ?? []
  const preview = job.status === 'open' ? await previewPool(jobId) : null

  const approved = Boolean(job.approved_at)
  const published = posts.length > 0
  const inState = (...s: PublicationState[]) => posts.filter((p) => s.includes(p.state)).length
  const failedPosts = inState('failed')
  const toCheck = inState('unknown')
  const sending = inState('sending')
  const byHand = inState('by-hand')
  // Done only when every channel really has the post.
  const allPosted = published && inState('posted') === posts.length
  const filled = job.status === 'closed_filled'
  const closed = job.status === 'closed_cancelled' || job.status === 'expired'
  const open = job.status === 'open'
  // A job stays a draft until one post is really up.
  const live = open || job.status === 'draft'
  const outOfDays = open && job.expires_at !== null && new Date(job.expires_at) < new Date()
  const accepted = applicants.find((a) => a.status === 'commission_agreed')
  const asked = applicants.filter((a) =>
    ['shortlisted', 'presented', 'commission_agreed', 'hired'].includes(a.status),
  ).length
  const taps = pubs.reduce((n, p) => n + (p.apply_count ?? 0), 0)

  // Exactly one phase is "current": the next thing that needs him.
  const current: string = closed ? '' : filled ? (client ? 'placement' : 'parent') : !approved
    ? 'post'
    // Still his to finish while a channel waits for him, until somebody applies.
    : !published || (live && applicants.length === 0 && !allPosted)
      ? 'publishing'
      : open && !accepted && applicants.length === 0
        ? 'pool'
        : open
          ? 'applicants'
          : !client
            ? 'parent'
            : 'placement'

  // The step he is ON always wins. Ranking `done` first meant the Applicants
  // phase was marked finished — and so collapsed — the moment somebody
  // applied, hiding the applicant behind a summary line that counted them.
  const state = (key: string, done: boolean): PhaseState =>
    current === key ? 'current' : done ? 'done' : 'todo'

  const status = placement?.status === 'ended'
    ? { tone: 'faded' as const, label: 'Ended' }
    : jobLabel(job.status, job.approved_at)

  return (
    <PageShell width="narrow">
      <PageHeader
        back={{ href: '/dashboard/jobs', label: 'Jobs' }}
        title={`${job.subject} · ${job.grade}`}
        subtitle={`${job.area} · ${job.days_per_week}×/week`}
        aside={<Badge tone={status.tone}>{status.label}</Badge>}
      />

      {closed && (
        <p className="rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm">
          <span className="font-semibold">This job is closed.</span>{' '}
          {CLOSE_REASONS.find((r) => r.value === job.close_reason)?.label ?? 'Nobody was hired'}.
        </p>
      )}

      {outOfDays && (
        <Card tone="attention" className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm font-semibold text-amber-900">This post ran out of days, so tutors cannot apply.</p>
          <ActionForm action={extendJob} fields={{ id: job.id }}>
            <Button variant="primary" pendingLabel="Saving…">Keep it open</Button>
          </ActionForm>
        </Card>
      )}

      <Money
        gross={Number(job.rate_amount)}
        percent={Number(job.commission_percent)}
        period={rateSuffix(job.rate_period)}
      />

      {!closed && <Stepper
        steps={[
          { label: 'Written', state: 'done' },
          { label: 'Approved', state: state('post', approved) },
          { label: 'Published', state: state('publishing', allPosted) },
          { label: 'Applicants', state: state('applicants', applicants.length > 0) },
          { label: 'Hired', state: filled ? 'done' : accepted ? 'current' : 'todo' },
          { label: 'Introduced', state: state('parent', filled && Boolean(client)) },
        ]}
      />}

      <div className="space-y-3">
        <Phase
          id="post"
          title="The post"
          state={state('post', approved)}
          summary={`${job.generated_by}${job.body_edited ? ' · hand-edited' : ''} · ${job.body.length} characters`}
        >
          <div className="space-y-4">
            <div className="whitespace-pre-wrap rounded-md border border-neutral-200 bg-neutral-50 p-4 text-sm leading-relaxed">
              {job.body}
            </div>

            {!approved && !closed && (channels ?? []).length > 0 && <ApproveAndPost jobId={job.id} channels={channels!} />}

            <div className="flex flex-wrap items-center gap-2">
              {!closed && <form action={setApproval}>
                <input type="hidden" name="id" value={job.id} />
                <input type="hidden" name="approve" value={approved ? '0' : '1'} />
                <Button variant={approved || (channels ?? []).length > 0 ? 'secondary' : 'next'} pendingLabel="Saving…">
                  {approved ? 'Withdraw approval' : (channels ?? []).length > 0 ? 'Only approve' : 'Approve'}
                </Button>
              </form>}
              <form action={regenerateJob}>
                <input type="hidden" name="id" value={job.id} />
                <Button
                  variant="secondary"
                  pendingLabel="Rewriting…"
                  confirm={job.body_edited ? 'Rewriting discards the edits you made by hand. Continue?' : undefined}
                >
                  Rewrite from fields
                </Button>
              </form>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-neutral-100 pt-4">
              <LinkButton href={`/dashboard/jobs/${job.id}/edit`} variant="secondary" size="sm">
                Edit the job&rsquo;s details
              </LinkButton>
              <span className="text-xs text-neutral-600">
                Subject, area, pay, commission and who it asks for.
              </span>
            </div>

            <details className="border-t border-neutral-100 pt-4">
              <summary className="cursor-pointer text-sm text-neutral-600 underline underline-offset-2">
                Edit the text by hand
              </summary>
              <form action={saveBody} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={job.id} />
                <textarea name="body" rows={14} defaultValue={job.body} className={inputClass} aria-label="Post text" />
                <p className="text-xs text-neutral-600">Saving clears the approval, so you re-read it once.</p>
                <Button variant="primary" pendingLabel="Saving…">
                  Save text
                </Button>
              </form>
            </details>
          </div>
        </Phase>

        <Phase
          id="publishing"
          title="Publishing"
          state={state('publishing', allPosted)}
          summary={
            published
              ? [
                  `In ${inState('posted')} of ${posts.length} channel${posts.length === 1 ? '' : 's'}`,
                  failedPosts > 0 ? `${failedPosts} failed` : '',
                  toCheck > 0 ? `${toCheck} to check` : '',
                  sending > 0 ? `${sending} being posted` : '',
                  byHand > 0 ? `${byHand} to post by hand` : '',
                  `${taps} apply tap${taps === 1 ? '' : 's'}`,
                ].filter(Boolean).join(' · ')
              : approved
                ? 'Ready to publish'
                : 'Approve it first'
          }
        >
          <PublishPanel jobId={job.id} approved={approved} live={live} posts={posts} channels={channels ?? []} />
        </Phase>

        {(open || sent.length > 0) && (
          <Phase
            id="pool"
            title="Talent pool"
            state={state('pool', sent.length > 0)}
            summary={
              sent.length > 0
                ? `${sent.length} messaged · ${sent.filter((m) => m.applied_at).length} applied`
                : preview && preview.chosen.length > 0
                  ? `${preview.chosen.length} fit and have not applied`
                  : preview && preview.skipped.length > 0
                    ? `${preview.skipped.length} in the pool · none can be messaged`
                    : 'The pool is empty'
            }
          >
            <TalentPanel jobId={job.id} preview={preview} sent={sent} />
          </Phase>
        )}

        <Phase
          id="applicants"
          title="Applicants"
          state={state('applicants', applicants.length > 0)}
          summary={
            applicants.length === 0
              ? 'Nobody yet'
              : `${applicants.length} applied · ${asked === 0 ? 'nobody asked' : `${asked} asked`}${accepted ? ' · 1 accepted' : ''}`
          }
        >
          <Applicants
            jobId={job.id}
            jobOpen={open}
            applicants={applicants}
            rateAmount={Number(job.rate_amount)}
            ratePeriod={job.rate_period}
            commissionPercent={Number(job.commission_percent)}
          />
        </Phase>

        <Phase
          id="parent"
          title="The parent"
          state={state('parent', Boolean(client))}
          summary={
            client
              ? `${client.full_name}${client.telegram_id ? ' · on Telegram' : ''}`
              : 'Needed before anyone can be introduced'
          }
        >
          <ClientPanel
            job={{
              id: job.id,
              subject: job.subject,
              grade: job.grade,
              area: job.area,
              days_per_week: job.days_per_week,
              status: job.status,
              hired_application_id: job.hired_application_id,
            }}
            client={client}
            unbilled={Boolean(client && placement && !placement.client_id && placement.status !== 'ended')}
            contactsReleased={Boolean(placement?.contacts_released_at)}
          />
        </Phase>

        {placement && (
          <Phase
            id="placement"
            title="The placement"
            state={state('placement', Boolean(placement.schedule))}
            summary={placement.schedule ? 'Schedule agreed' : 'No schedule noted yet'}
          >
            <PlacementPanel placement={placement} today={addisToday()} replacementJobId={replacement?.id ?? null} />
          </Phase>
        )}
      </div>

      {(open || job.status === 'draft' || closed) && (
        <details open={closed && pubs.some((p) => p.error)} className="rounded-xl border border-neutral-200 bg-white">
          <summary className="flex min-h-[3.25rem] items-center px-4 text-sm font-semibold">
            {closed ? 'Update the channel posts again' : 'Close this job without hiring'}
          </summary>
          <div className="border-t border-neutral-200 p-4">
            <CloseJobForm jobId={job.id} posts={pubs.filter((p) => p.posted_at).length} asked={asked} retry={closed} />
          </div>
        </details>
      )}
    </PageShell>
  )
}

/** Who gets what. The post advertises the tutor's number, so show all three. */
function Money({ gross, percent, period }: { gross: number; percent: number; period: string }) {
  const s = split(gross, percent)
  const upfront = prepaymentCents(s.grossCents, percent)
  return (
    <dl className="grid gap-x-6 gap-y-1 rounded-xl border border-neutral-200 bg-white p-4 text-sm sm:grid-cols-2">
      <div className="flex justify-between gap-3">
        <dt className="text-neutral-600">Parent pays</dt>
        <dd className="font-semibold tabular-nums">{formatEtb(s.grossCents)} ETB{period}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-neutral-600">Tutor gets</dt>
        <dd className="font-semibold tabular-nums">{formatEtb(s.netCents)} ETB{period}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-neutral-600">You keep ({percent}%)</dt>
        <dd className="font-semibold tabular-nums text-green-800">{formatEtb(s.commissionCents)} ETB{period}</dd>
      </div>
      {upfront > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="text-neutral-600">Tutor pre-pays</dt>
          <dd
            className="font-semibold tabular-nums text-green-800"
            title="A one-off charge before the first lesson, on top of the fee deducted every period"
          >
            {formatEtb(upfront)} ETB once
          </dd>
        </div>
      )}
    </dl>
  )
}
