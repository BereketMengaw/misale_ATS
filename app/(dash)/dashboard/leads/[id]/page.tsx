import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { notFound } from 'next/navigation'
import { findParentByPhone, loadLead, loadLeads } from '@/lib/leads/service'
import { LEAD_SOURCES } from '@/lib/leads/types'
import { addisToday } from '@/lib/plan/week'
import { CallButton } from '@/components/call-button'
import { readablePhone } from '@/components/phone'
import { momentLabel, nearDayLabel } from '@/components/day'
import { leadChoices } from '@/components/leads/choices'
import { KnownParentNote } from '@/components/leads/known-parent'
import { LeadForm } from '@/components/leads/lead-form'
import { MakeJob } from '@/components/leads/make-job'
import { CallBackForm, LostForm } from '@/components/leads/outcome'
import { LeadBadge } from '@/components/leads/status'
import { ActionForm, Card, LinkButton, PageHeader, PageShell } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { setLeadStatus } from '../actions'

export const dynamic = 'force-dynamic'

/** One parent: ring them, then say how it went. */
export default async function LeadPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ saved?: string }>
}) {
  await requireOperator()
  const [{ id }, { saved }] = await Promise.all([params, searchParams])
  const leadId = Number(id)
  if (!Number.isSafeInteger(leadId) || leadId < 1) notFound()

  const lead = await loadLead(leadId)
  if (!lead) notFound()

  const [choices, { leads }, parent] = await Promise.all([leadChoices(), loadLeads(), findParentByPhone(lead.phone)])
  const today = addisToday()
  const before = leads.filter((l) => l.phone === lead.phone && l.id !== lead.id)
  const open = lead.status === 'new' || lead.status === 'call_back'

  const source = LEAD_SOURCES.find((s) => s.value === lead.source)?.label
  const status = lead.callBackOn
    ? `Call back ${nearDayLabel(lead.callBackOn, today)}`
    : lead.status === 'lost' && lead.lostReason ? `Lost: ${lead.lostReason}` : null

  return (
    <PageShell width="narrow">
      <PageHeader
        back={{ href: '/dashboard/leads', label: 'Leads' }}
        title={lead.parentName ?? readablePhone(lead.phone)}
        aside={<LeadBadge status={lead.status} due={lead.callDue} />}
        subtitle={[status, source, lead.schoolName, lead.campaignName, `rang ${momentLabel(lead.createdAt)}`].filter(Boolean).join(' · ')}
      />

      {saved && (
        <p role="status" className="rounded-md bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">
          Saved. What happens next?
        </p>
      )}

      {parent && parent.clientId !== lead.clientId && <KnownParentNote parent={parent} />}
      {before.length > 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="font-semibold">This number is on another lead:</span>{' '}
          {before.slice(0, 3).map((l) => (
            <Link key={l.id} href={`/dashboard/leads/${l.id}`} className="mr-2 underline underline-offset-4">
              {l.parentName ?? 'No name'}, {momentLabel(l.createdAt)}
            </Link>
          ))}
        </p>
      )}

      <CallButton phone={lead.phone} size="lg" className="w-full sm:w-auto">Call {readablePhone(lead.phone)}</CallButton>

      {lead.notes && (
        <Card className="p-4">
          <p className="text-sm font-semibold">Your notes</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{lead.notes}</p>
        </Card>
      )}

      {lead.jobPostId ? (
        <Card tone="next" className="p-5">
          <p className="font-display text-2xl font-bold">The job is made</p>
          <p className="mb-4 mt-1 text-sm text-neutral-200">Read the post, approve it, then publish it to your channels.</p>
          <LinkButton href={`/dashboard/jobs/${lead.jobPostId}`} variant="next" size="lg" className="w-full sm:w-auto">Open the job</LinkButton>
        </Card>
      ) : (
        <>
          {lead.status === 'lost' && (
            <ActionForm action={setLeadStatus} fields={{ leadId: lead.id, status: 'new' }}>
              <Button variant="next" pendingLabel="Saving…">They called again. Open this lead</Button>
            </ActionForm>
          )}

          {lead.status !== 'lost' && (
            <Card className="p-4 sm:p-5">
              <h2 className="mb-3 font-display text-xl font-bold">They want a tutor</h2>
              <MakeJob lead={lead} />
            </Card>
          )}

          {open && (
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Fold title="Call back later"><CallBackForm leadId={lead.id} today={today} current={lead.callBackOn} /></Fold>
              <Fold title="They are not interested"><LostForm leadId={lead.id} /></Fold>
            </div>
          )}
        </>
      )}

      <Fold title="Change the details">
        {/* A new key after each save, so the boxes show what is stored now. */}
        <LeadForm key={[lead.parentName, lead.phone, lead.grade, lead.subject, lead.area, lead.daysPerWeek, lead.hoursPerDay, lead.budgetCents, lead.budgetPeriod].join()} lead={lead} {...choices} />
        {!lead.jobPostId && lead.status !== 'lost' && (
          <div className="mt-5 flex flex-wrap items-start gap-2 border-t border-neutral-200 pt-4">
            {lead.status !== 'won' && (
              <ActionForm action={setLeadStatus} fields={{ leadId: lead.id, status: 'won' }}>
                <Button variant="ghost" size="sm" pendingLabel="Saving…">Mark won without a job</Button>
              </ActionForm>
            )}
            {lead.status !== 'new' && (
              <ActionForm action={setLeadStatus} fields={{ leadId: lead.id, status: 'new' }}>
                <Button variant="ghost" size="sm" pendingLabel="Saving…">Put back to New</Button>
              </ActionForm>
            )}
          </div>
        )}
      </Fold>
    </PageShell>
  )
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="rounded-xl border border-neutral-200 bg-white">
      <summary className="flex min-h-[3.25rem] items-center px-4 font-semibold">{title}</summary>
      <div className="border-t border-neutral-200 p-4">{children}</div>
    </details>
  )
}
