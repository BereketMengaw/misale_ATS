import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { loadOverview } from '@/lib/dashboard/overview'
import { formatEtb } from '@/lib/money/commission'
import { NumberCard, Overview } from '@/components/today/overview'
import { loadToday, type Decision, type Sendable } from '@/lib/dashboard/today'
import { addisToday } from '@/lib/plan/week'
import { smsCost } from '@/lib/messaging/sms'
import { outboxPurposeLabel } from '@/lib/ui/labels'
import { CallButton } from '@/components/call-button'
import { readablePhone } from '@/components/phone'
import { dayLabel } from '@/components/day'
import { Icon, type IconName } from '@/components/icon'
import { EndPlacementForm, ReplacementButton } from '@/components/jobs/ending'
import { FailedPostActions } from '@/components/jobs/failed-post'
import { HireButton } from '@/components/jobs/hire-button'
import { QueueInvoiceButton } from '@/components/money/queue-invoice'
import { GenerateForm } from '@/components/money/invoice-forms'
import { SendCard } from '@/components/send-card'
import { Button } from '@/components/ui/button'
import { ActionForm, Badge, Card, ErrorNote, LinkButton, PageHeader, PageShell, Row, Rows } from '@/components/ui'
import type { Variant } from '@/components/ui/styles'
import { markSent, markQuitNoticeHandled } from './actions'
import { presentTop } from './jobs/actions'
import { requestPrepayment } from './money/actions'
import { toggleTask } from './plan/actions'

export const dynamic = 'force-dynamic'

type Item =
  | { type: 'send'; key: string; message: Sendable }
  | { type: 'decision'; key: string; decision: Decision }

/** The order the day is worked in: families first, then people, then money, then the rest. */
const GROUPS = [
  { key: 'urgent', title: 'A family may lose their tutor' },
  { key: 'calls', title: 'Calls' },
  { key: 'send', title: 'Messages to send', note: 'Nothing here sends itself. You send it from your own number.' },
  { key: 'hiring', title: 'Jobs and tutors' },
  { key: 'money', title: 'Money' },
  { key: 'flyers', title: 'Flyers' },
  { key: 'tasks', title: 'Your tasks' },
] as const

type GroupKey = (typeof GROUPS)[number]['key']

const GROUP_OF: Record<Decision['kind'], GroupKey> = {
  quit: 'urgent',
  'call-back': 'calls', 'new-lead': 'calls',
  hire: 'hiring', present: 'hiring', blocked: 'hiring', publish: 'hiring', 'post-failed': 'hiring',
  'nobody-said-yes': 'hiring', 'no-applicants': 'hiring', 'expired-job': 'hiring', 'draft-job': 'hiring',
  chase: 'money', prepay: 'money', 'pay-worker': 'money',
  'invoices-not-made': 'money', 'payouts-due': 'money', 'unmatched-payments': 'money',
  'review-photos': 'flyers',
  task: 'tasks',
}

const groupOf = (i: Item): GroupKey =>
  i.type === 'send' ? 'send' : GROUP_OF[i.decision.kind]

/**
 * The daily desk. One thing is at the top, in the green card, with the only
 * orange button on the page. Do it, and the next one takes its place.
 *
 * Bot health and the raw message log moved to Settings — they are how you
 * debug the bot, not how you run the agency.
 */
export default async function TodayPage() {
  await requireOperator()
  const [{ sendables, decisions, running, problems }, overview] = await Promise.all([loadToday(), loadOverview()])
  const thisMonth = overview.commission?.at(-1)

  const all: Item[] = [
    ...sendables.map((m): Item => ({ type: 'send', key: `send-${m.id}`, message: m })),
    ...decisions.map((d): Item => ({ type: 'decision', key: d.key, decision: d })),
  ]
  const groups = GROUPS.map((g) => ({ ...g, items: all.filter((i) => groupOf(i) === g.key) }))
  const first = groups.find((g) => g.items.length > 0)
  const next = first?.items[0]

  return (
    <PageShell>
      <PageHeader
        title="Today"
        subtitle={`${dayLabel(addisToday())} · ${
          all.length === 0 ? 'nothing is waiting' : all.length === 1 ? '1 thing needs you' : `${all.length} things need you`
        }`}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <NumberCard
          href="/dashboard/money?tab=month" label="Commission this month" colour="violet" icon="trend"
          value={thisMonth ? `${formatEtb(thisMonth.cents)} ETB` : 'Not known'}
        />
        <NumberCard href="/dashboard/people" label="Tutors in the pool" colour="sky" icon="tutors" value={running.poolSize.toLocaleString('en-US')} />
        <NumberCard href="/dashboard/jobs" label="Live jobs" colour="peach" icon="job" value={String(running.liveJobs)} />
        <NumberCard href="/dashboard/jobs?phase=filled" label="Placements running" colour="mint" icon="placed" value={String(running.placements)} />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Quick href="/dashboard/leads/new" icon="phone">New call</Quick>
        <Quick href="/dashboard/jobs/new" icon="job">New job</Quick>
        <Quick href="/dashboard/marketing/send" icon="flyer">Send flyers</Quick>
      </div>

      {problems.length > 0 && (
        <ErrorNote>
          <span className="font-semibold">This list is not complete. The rest still works.</span>
          {problems.map((p) => <span key={p} className="block">{p}</span>)}
          {/* A plain link: a full reload is what asks for the missing part again. */}
          <a href="/dashboard" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Try again</a>
        </ErrorNote>
      )}

      {next && first && (
        <Card tone="next" className="p-5">
          <p className="text-sm font-semibold text-neutral-200">Do this next · {first.title}</p>
          <div className="mt-2">
            <NextUp item={next} />
          </div>
        </Card>
      )}

      {groups.map((g) => {
        const rest = g.items.filter((i) => i !== next)
        if (rest.length === 0) return null
        return (
          <section key={g.key} aria-labelledby={`group-${g.key}`}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id={`group-${g.key}`} className="font-display text-xl font-bold">
                {g.title} <span className="font-sans text-sm font-semibold text-neutral-500">{rest.length}</span>
              </h2>
              {'note' in g && <p className="text-xs text-neutral-600">{g.note}</p>}
            </div>
            <Card>
              <Rows>{rest.map((i) => <ItemRow key={i.key} item={i} />)}</Rows>
            </Card>
          </section>
        )
      })}

      {all.length === 0 && problems.length === 0 && (
        <Card className="px-5 py-10 text-center">
          <p className="font-display text-2xl font-bold">You are done for now.</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-600">
            New calls, tutors who say yes, flyer photos and late invoices come here by themselves.
            A good use of a quiet hour is giving out more flyers.
          </p>
        </Card>
      )}

      <Link href="/dashboard/plan" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
        See the whole week
      </Link>

      <Overview data={overview} />
    </PageShell>
  )
}

function Quick({ href, icon, children }: { href: string; icon: IconName; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-[4.25rem] flex-col items-center justify-center gap-1 rounded-xl border border-neutral-200 bg-white px-2 text-center text-sm font-semibold hover:border-green-200 hover:bg-green-50 sm:min-h-14 sm:flex-row sm:gap-2"
    >
      <Icon name={icon} />
      {children}
    </Link>
  )
}

/** The dark card: the same item, bigger, with everything needed to finish it. */
function NextUp({ item }: { item: Item }) {
  if (item.type === 'send') {
    return (
      <>
        <p className="font-display text-2xl font-bold leading-tight">
          Send {outboxPurposeLabel(item.message.purpose).toLowerCase()} to {item.message.recipient}
        </p>
        <p className="mt-1 text-sm text-neutral-200"><SendFacts message={item.message} /></p>
        <div className="mt-3 rounded-md bg-white p-4 text-ink">
          <SendBody message={item.message} next />
        </div>
      </>
    )
  }
  const { title, detail } = item.decision
  return (
    <>
      <p className="break-words font-display text-2xl font-bold leading-tight">{title}</p>
      <p className="mt-1 text-sm text-neutral-200">{detail}</p>
      <Extra decision={item.decision} dark />
      <div className="mt-4 [&_button]:w-full [&_a]:w-full sm:[&_a]:w-auto sm:[&_button]:w-auto">
        <DecisionAction decision={item.decision} next />
      </div>
    </>
  )
}

function ItemRow({ item }: { item: Item }) {
  if (item.type === 'send') return <SendRow message={item.message} />

  const d = item.decision
  const { title, detail } = d
  const lead = d.kind === 'call-back' || d.kind === 'new-lead' ? d : null
  return (
    <Row>
      <div className="min-w-0 grow">
        <p className="break-words font-semibold">
          {lead ? (
            <Link href={`/dashboard/leads/${lead.leadId}`} className="underline-offset-4 hover:underline">{title}</Link>
          ) : title}
        </p>
        <p className="text-sm text-neutral-600">{detail}</p>
        <Extra decision={d} />
      </div>
      <div className="shrink-0 sm:max-w-[16rem]">
        <DecisionAction decision={d} />
      </div>
    </Row>
  )
}

/** What he should read before tapping: the terms, or the tutor's own words. */
function Extra({ decision: d, dark = false }: { decision: Decision; dark?: boolean }) {
  const strong = dark ? 'font-semibold text-white' : 'font-semibold text-ink'
  const box = `mt-1 text-sm ${dark ? 'text-neutral-200' : 'text-neutral-600'}`
  if (d.kind === 'present' || (d.kind === 'nobody-said-yes' && d.size > 0)) {
    return <p className={box}><span className={strong}>They will be told:</span> {d.terms}</p>
  }
  if (d.kind === 'post-failed') return <p className={box}>{d.reason}</p>
  if (d.kind === 'quit') {
    return (
      <>
        {/* Their own words: "next month" and "I stopped yesterday" are the
            same row otherwise. */}
        <p className={box}><span className={strong}>They said:</span> “{d.said}”</p>
        {d.phone && (
          <a className={`inline-flex min-h-11 items-center gap-2 underline underline-offset-4 ${strong}`} href={`tel:${d.phone}`}>
            <Icon name="phone" size={18} /> {readablePhone(d.phone)}
          </a>
        )}
      </>
    )
  }
  return null
}

function SendFacts({ message }: { message: Sendable }) {
  const cost = smsCost(message.body)
  return (
    <>
      {[
        message.phone && readablePhone(message.phone),
        `${cost.segments} SMS`,
        cost.encoding === 'UCS-2' ? 'Amharic' : 'English',
        message.lateBy !== null && `${message.lateBy} days late`,
      ].filter(Boolean).join(' · ')}
    </>
  )
}

/** One queued message. It stays one line until opened: a stack of QR codes is not a queue, it is a wall. */
function SendRow({ message }: { message: Sendable }) {
  return (
    <details className="group">
      <summary className="flex min-h-[4.25rem] list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 grow">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
            {outboxPurposeLabel(message.purpose)} to {message.recipient}
            {message.lateBy !== null && <Badge tone="red">{message.lateBy} days late</Badge>}
          </span>
          <span className="block text-sm text-neutral-600"><SendFacts message={message} /></span>
        </span>
        <span className="text-sm font-semibold underline underline-offset-4 group-open:hidden">Open</span>
        <span className="hidden text-sm underline underline-offset-4 group-open:inline">Close</span>
      </summary>
      <div className="px-4 pb-4">
        <SendBody message={message} />
      </div>
    </details>
  )
}

function SendBody({ message, next = false }: { message: Sendable; next?: boolean }) {
  return (
    <>
      <SendCard phone={message.phone} body={message.body} recipient={message.recipient} next={next} />
      <form action={markSent} className="mt-3 border-t border-neutral-200 pt-3">
        <input type="hidden" name="outboxId" value={message.id} />
        <Button variant="secondary" size="sm" pendingLabel="Saving…">
          Mark sent
        </Button>
      </form>
    </>
  )
}

/**
 * End it, find somebody new, then put the notice away. Only the step he is on
 * is orange; the notice stays until he says it is dealt with.
 */
function QuitActions({ decision: d, next }: { decision: Extract<Decision, { kind: 'quit' }>; next: boolean }) {
  return (
    <div className={`space-y-3 ${next ? 'rounded-md bg-white p-4 text-ink' : ''}`}>
      {d.placementId !== null && !d.ended && (
        <details className="group rounded-md border border-neutral-300 bg-white">
          <summary className={`flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm font-semibold ${next ? 'bg-accent-500 group-open:bg-white' : ''}`}>End placement</summary>
          <div className="border-t border-neutral-200 p-3">
            <EndPlacementForm placementId={d.placementId} today={addisToday()} variant={next ? 'next' : 'primary'} />
          </div>
        </details>
      )}
      {d.ended && <p className="text-sm font-semibold">The placement is ended.</p>}
      {d.placementId !== null && <ReplacementButton placementId={d.placementId} variant={next && d.ended ? 'next' : 'secondary'} />}
      {d.jobId !== null && <Link href={`/dashboard/jobs/${d.jobId}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Open the placement</Link>}
      {/* A plain form, like Mark sent: it records that this is handled. */}
      <form action={markQuitNoticeHandled}>
        <input type="hidden" name="noticeId" value={d.noticeId} />
        <Button variant={next && d.placementId === null ? 'next' : 'secondary'} pendingLabel="Marking…">I have dealt with it</Button>
      </form>
    </div>
  )
}

/** Each decision carries exactly one button, and it is the obvious one. */
function DecisionAction({ decision, next = false }: { decision: Decision; next?: boolean }) {
  const size = next ? 'lg' : 'sm'
  const look = (usual: Variant): Variant => (next ? 'next' : usual)

  switch (decision.kind) {
    case 'call-back':
    case 'new-lead':
      return (
        <CallButton phone={decision.phone} then={`/dashboard/leads/${decision.leadId}`} variant={look('primary')} size={size}>
          Call {readablePhone(decision.phone)}
        </CallButton>
      )
    case 'review-photos':
      return (
        <LinkButton href={`/dashboard/marketing/review?campaign=${decision.campaignId}`} variant={look('primary')} size={size}>
          Check photos
        </LinkButton>
      )
    case 'pay-worker':
      // The transfer happens in his banking app, so this opens the worker's
      // number and amount rather than claiming the money has gone.
      return (
        <LinkButton href={`/dashboard/marketing/workers#worker-${decision.workerId}`} variant={look('secondary')} size={size}>
          Pay
        </LinkButton>
      )
    case 'task':
      return (
        <ActionForm action={toggleTask} fields={{ taskId: decision.taskId, done: 1 }}>
          <Button variant={look('secondary')} size={size} pendingLabel="Saving…">
            <Icon name="check" size={18} /> Done
          </Button>
        </ActionForm>
      )
    case 'quit':
      return <QuitActions decision={decision} next={next} />
    case 'hire':
      return (
        <HireButton applicationId={decision.applicationId} variant={look('success')} size={size} />
      )
    case 'nobody-said-yes':
      if (decision.size === 0) {
        return <LinkButton href={`/dashboard/jobs/${decision.jobId}`} variant={look('secondary')} size={size}>Open the job</LinkButton>
      }
    // falls through
    case 'present':
      return (
        <ActionForm action={presentTop} fields={{ id: decision.jobId, size: decision.size }} keep askAgainJob={decision.jobId}>
          <Button
            variant={look('primary')}
            size={size}
            pendingLabel="Asking…"
            confirm={`Message ${decision.size} tutor(s) with these terms? ${decision.terms} This cannot be unsent.`}
          >
            {decision.kind === 'present' ? 'Ask top' : 'Ask the next'} {decision.size}
          </Button>
        </ActionForm>
      )
    case 'blocked':
      // Nothing to offer: the only way forward is changing the job itself.
      return (
        <LinkButton href={`/dashboard/jobs/${decision.jobId}`} variant={look('secondary')} size={size}>
          Open the job
        </LinkButton>
      )
    case 'publish':
      // Which channels is a real choice, so this goes to the job rather than
      // guessing on his behalf.
      return (
        <LinkButton href={`/dashboard/jobs/${decision.jobId}#publishing`} variant={look('primary')} size={size}>
          Publish
        </LinkButton>
      )
    case 'post-failed':
      return <FailedPostActions {...decision} variant={look('primary')} size={size} keep />
    // These open the place the work is done. Nothing happens on the tap itself.
    case 'draft-job':
      return <LinkButton href={`/dashboard/jobs/${decision.jobId}#post`} variant={look('primary')} size={size}>Read and approve</LinkButton>
    case 'no-applicants':
      return <LinkButton href={`/dashboard/jobs/${decision.jobId}#pool`} variant={look('secondary')} size={size}>Try your tutors</LinkButton>
    case 'expired-job':
      return <LinkButton href={`/dashboard/jobs/${decision.jobId}`} variant={look('secondary')} size={size}>Open the job</LinkButton>
    case 'invoices-not-made':
      return decision.count > 0
        ? <GenerateForm period={decision.period} fixed variant={look('primary')} size={size} />
        : <LinkButton href={`/dashboard/jobs/${decision.blocked[0]?.jobId ?? ''}`} variant={look('secondary')} size={size}>Open the job</LinkButton>
    case 'payouts-due':
      return <LinkButton href="/dashboard/money?tab=payouts" variant={look('secondary')} size={size}>See payouts</LinkButton>
    case 'unmatched-payments':
      return <LinkButton href="/dashboard/money?tab=unmatched" variant={look('secondary')} size={size}>Match them</LinkButton>
    case 'chase':
      return (
        <QueueInvoiceButton invoiceId={decision.invoiceId} chase={decision.late} variant={look('secondary')} size={size} />
      )
    case 'prepay':
      // Sent over Telegram, not queued as an SMS: the tutor is on the bot.
      return (
        <ActionForm action={requestPrepayment} fields={{ prepaymentId: decision.prepaymentId, chase: decision.late ? 1 : 0 }} keep>
          <Button variant={look('secondary')} size={size} pendingLabel="Sending…">
            {decision.late ? 'Chase it' : 'Ask for it'}
          </Button>
        </ActionForm>
      )
  }
}
