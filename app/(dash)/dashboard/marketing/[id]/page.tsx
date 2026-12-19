import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { notFound } from 'next/navigation'
import { costLabel } from '@/lib/marketing/results'
import { loadCampaign } from '@/lib/marketing/service'
import type { Assignment, AssignmentStatus } from '@/lib/marketing/types'
import { dayLabel } from '@/components/day'
import { ActionForm, Badge, Card, LinkButton, PageHeader, PageShell, Row, Rows, Stat, type Tone } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { cancelAssignment, finishCampaign, sendWork } from '../actions'

export const dynamic = 'force-dynamic'

/** In the order he acts on them. */
const GROUPS: { status: AssignmentStatus; title: string; tone: Tone; badge: string }[] = [
  { status: 'submitted', title: 'Photo to check', tone: 'blue', badge: 'Photo in' },
  { status: 'planned', title: 'Not sent yet', tone: 'neutral', badge: 'Not sent' },
  { status: 'rejected', title: 'Waiting for a better photo', tone: 'amber', badge: 'Sent back' },
  { status: 'sent', title: 'With the worker', tone: 'neutral', badge: 'Sent' },
  { status: 'approved', title: 'Done', tone: 'green', badge: 'Approved' },
  { status: 'cancelled', title: 'Cancelled', tone: 'faded', badge: 'Cancelled' },
]

const schoolsWord = (n: number) => `${n} school${n === 1 ? '' : 's'}`

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOperator()
  const id = Number((await params).id)
  if (!Number.isSafeInteger(id) || id < 1) notFound()
  const detail = await loadCampaign(id)
  if (!detail) notFound()

  const { campaign: c, assignments, unsent } = detail
  const active = c.status === 'active'
  const total = assignments.filter((a) => a.status !== 'cancelled').length
  const toCheck = c.counts.submitted
  const pickFirst = active && total === 0
  // One orange button: photos, then sending, then picking.
  const sendFirst = toCheck === 0 ? unsent.find((u) => u.linked)?.workerId : undefined

  return (
    <PageShell>
      <PageHeader
        back={{ href: '/dashboard/marketing', label: 'Marketing' }}
        title={c.name}
        aside={<Badge tone={active ? 'green' : 'faded'}>{active ? 'Running' : 'Finished'}</Badge>}
        subtitle={`${dayLabel(c.startsOn)}${c.endsOn ? ` to ${dayLabel(c.endsOn)}` : ''} · ${c.flyersPerSchool} flyers and ${costLabel(c.payPerSchoolCents)} for each school`}
        action={active && !pickFirst ? (
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/dashboard/marketing/${id}/pick`} variant="secondary">Pick more schools</LinkButton>
            <LinkButton href={`/dashboard/marketing/${id}/qr`} variant="secondary">QR codes for flyers</LinkButton>
          </div>
        ) : undefined}
      />

      {toCheck > 0 && (
        <Card tone="next" className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="font-display text-2xl font-bold">{toCheck} photo{toCheck === 1 ? '' : 's'} to check</p>
          <LinkButton href={`/dashboard/marketing/review?campaign=${id}`} variant="next" size="lg" className="w-full sm:w-auto">Check photos</LinkButton>
        </Card>
      )}

      {pickFirst && (
        <Card tone="next" className="p-5">
          <p className="font-display text-2xl font-bold">Pick the schools</p>
          <p className="mb-4 mt-1 text-sm text-neutral-200">The best ones are at the top of the list. Then choose who goes, and when.</p>
          <LinkButton href={`/dashboard/marketing/${id}/pick`} variant="next" size="lg" className="w-full sm:w-auto">Pick schools</LinkButton>
        </Card>
      )}

      {active && unsent.length > 0 && (
        <Card>
          <h2 className="px-4 pt-4 font-display text-xl font-bold">Send the work</h2>
          <p className="px-4 pb-1 text-sm text-neutral-600">The worker gets one Telegram message for each school, with the map, flyers, day and pay.</p>
          <Rows>
            {unsent.map((u) => (
              <Row key={u.workerId}>
                <p className="min-w-0 grow">
                  <span className="font-semibold">{u.workerName}</span>
                  <span className="text-sm text-neutral-600"> · {schoolsWord(u.schools)} ready</span>
                  {!u.linked && <span className="block text-sm text-amber-800">Has not opened the bot link, so nothing can be sent yet.</span>}
                </p>
                {u.linked ? (
                  <ActionForm action={sendWork} fields={{ campaignId: id, workerId: u.workerId }}>
                    <Button
                      variant={u.workerId === sendFirst ? 'next' : 'primary'} pendingLabel="Sending…" className="w-full"
                      confirm={`Send ${schoolsWord(u.schools)} to ${u.workerName} on Telegram now? This cannot be unsent.`}
                    >
                      Send {schoolsWord(u.schools)}
                    </Button>
                  </ActionForm>
                ) : (
                  <LinkButton href={`/dashboard/marketing/workers#worker-${u.workerId}`} variant="secondary">Share the link</LinkButton>
                )}
              </Row>
            ))}
          </Rows>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Schools done" value={`${c.counts.approved} of ${total}`} />
        <Stat label="Calls" value={String(c.result.leads)} sub={`${costLabel(c.result.costPerLeadCents)} per call`} />
        <Stat label="Families won" value={String(c.result.won)} sub={`${costLabel(c.result.costPerWonCents)} per family`} />
        <Stat label="Cost so far" value={costLabel(c.result.costCents)} sub="Worker pay only" />
      </div>

      {GROUPS.map((g) => {
        const rows = assignments.filter((a) => a.status === g.status)
        if (rows.length === 0) return null
        const body = (
          <Card><Rows>{rows.map((a) => <AssignmentRow key={a.id} a={a} badge={<Badge tone={g.tone}>{g.badge}</Badge>} />)}</Rows></Card>
        )
        const heading = <>{g.title} <span className="font-sans text-sm font-semibold text-neutral-500">{rows.length}</span></>
        // Finished business stays folded, so the open work is what he scrolls past.
        return g.status === 'approved' || g.status === 'cancelled' ? (
          <details key={g.status}>
            <summary className="mb-2 min-h-11 py-2 font-display text-xl font-bold">{heading}</summary>
            {body}
          </details>
        ) : (
          <section key={g.status}><h2 className="mb-2 font-display text-xl font-bold">{heading}</h2>{body}</section>
        )
      })}

      {active && total > 0 && (
        <div className="border-t border-neutral-300 pt-4">
          <ActionForm action={finishCampaign} fields={{ campaignId: id }}>
            <Button variant="secondary" pendingLabel="Saving…" confirm="Finish this campaign? You cannot add or send more schools after this. Photos already on their way can still come in and be paid.">
              Finish this campaign
            </Button>
          </ActionForm>
        </div>
      )}
    </PageShell>
  )
}

function AssignmentRow({ a, badge }: { a: Assignment; badge: React.ReactNode }) {
  const place = [a.schoolArea, a.schoolSubCity].filter(Boolean).join(', ')
  return (
    <Row>
      <div className="min-w-0 grow">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`/dashboard/marketing/schools/${a.schoolId}`} className="font-semibold underline-offset-4 hover:underline">{a.schoolName}</Link>
          {badge}
          {a.status === 'approved' && <Badge tone={a.paidAt ? 'faded' : 'amber'}>{a.paidAt ? 'Paid' : 'Not paid'}</Badge>}
        </p>
        <p className="text-sm text-neutral-600">
          {[a.workerName, dayLabel(a.plannedOn), `${a.flyersPlanned} flyers`, costLabel(a.payCents)].join(' · ')}
        </p>
        <p className="text-sm text-neutral-600">
          {place && `${place} · `}
          <a href={a.mapUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">Map</a>
          {a.photoUrl && a.status !== 'planned' && (
            <> · <a href={a.photoUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">Photo</a></>
          )}
        </p>
        {a.status === 'rejected' && a.rejectReason && <p className="text-sm text-amber-800">{a.rejectReason}</p>}
        {a.paidRef && <p className="text-sm text-neutral-600">Transfer {a.paidRef}</p>}
      </div>
      {['planned', 'sent', 'rejected'].includes(a.status) && (
        <ActionForm action={cancelAssignment} fields={{ assignmentId: a.id }}>
          <Button
            variant="ghost" size="sm" pendingLabel="Cancelling…"
            confirm={a.status === 'planned' ? `Cancel ${a.schoolName}?` : `Cancel ${a.schoolName}? ${a.workerName} already has it and is not told, so ring them.`}
          >
            Cancel
          </Button>
        </ActionForm>
      )}
    </Row>
  )
}
