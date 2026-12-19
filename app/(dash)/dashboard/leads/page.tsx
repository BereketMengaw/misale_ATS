import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { loadLeads } from '@/lib/leads/service'
import type { Lead } from '@/lib/leads/types'
import { addisToday } from '@/lib/plan/week'
import { CallButton } from '@/components/call-button'
import { readablePhone } from '@/components/phone'
import { momentLabel, nearDayLabel } from '@/components/day'
import { LeadBadge } from '@/components/leads/status'
import { Card, EmptyState, LinkButton, LinkRow, PageHeader, PageShell, Row, Rows } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/styles'

export const dynamic = 'force-dynamic'

const SHOWN = 8

/** Parents who rang, in the order to ring them. */
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  await requireOperator()
  const { q = '', all } = await searchParams
  const { leads } = await loadLeads()
  const today = addisToday()

  const needle = q.trim().toLowerCase()
  // 0911… and +251911… are the same person.
  const digits = needle.replace(/[\s+-]/g, '').replace(/^(251|0)/, '')
  const found = needle
    ? leads.filter((l) =>
        [l.parentName, l.schoolName, l.area].some((v) => v?.toLowerCase().includes(needle)) ||
        (/^\d{3,}$/.test(digits) && l.phone.includes(digits)))
    : leads

  const callNow = found.filter((l) => l.callDue || l.status === 'new')
  const groups = [
    { key: 'later', title: 'Call back later', empty: 'No calls booked.', leads: found.filter((l) => l.status === 'call_back' && !l.callDue) },
    { key: 'won', title: 'Won', empty: 'No families won yet.', leads: found.filter((l) => l.status === 'won') },
    { key: 'lost', title: 'Lost', empty: 'None lost.', leads: found.filter((l) => l.status === 'lost') },
  ]

  return (
    <PageShell>
      <PageHeader
        title="Leads"
        subtitle="Parents who contacted you. Work down the list."
        action={<LinkButton href="/dashboard/leads/new" variant={callNow.length ? 'primary' : 'next'}>New call</LinkButton>}
      />

      {leads.length === 0 ? (
        <EmptyState action={<LinkButton href="/dashboard/marketing/send" variant="secondary">Send flyers</LinkButton>}>
          No calls yet. When a parent rings, tap New call and write down the number. Flyers at good
          schools are what make the phone ring.
        </EmptyState>
      ) : (
        <>
          <form className="flex max-w-md gap-2" role="search">
            <input name="q" defaultValue={q} type="search" aria-label="Search leads" placeholder="Phone, name or school" className={inputClass} />
            <Button variant="secondary">Search</Button>
          </form>

          {needle && found.length === 0 && (
            <EmptyState action={<LinkButton href="/dashboard/leads" variant="secondary">Show everyone</LinkButton>}>
              Nobody matches &ldquo;{q}&rdquo;. If this is a new parent, tap New call.
            </EmptyState>
          )}

          {(!needle || callNow.length > 0) && (
            <section>
              <h2 className="mb-2 font-display text-xl font-bold">
                Call now <span className="font-sans text-sm font-semibold text-neutral-500">{callNow.length}</span>
              </h2>
              {callNow.length === 0 ? (
                <Card className="p-4 text-sm text-neutral-600">Nobody is waiting for a call. Well done.</Card>
              ) : (
                <Card>
                  <Rows>
                    {callNow.map((l, i) => (
                      <Row key={l.id}>
                        <div className="min-w-0 grow">
                          <p className="flex flex-wrap items-center gap-2">
                            <Link href={`/dashboard/leads/${l.id}`} className="font-semibold underline-offset-4 hover:underline">
                              {l.parentName ?? readablePhone(l.phone)}
                            </Link>
                            <LeadBadge status={l.status} due={l.callDue} />
                          </p>
                          <p className="text-sm text-neutral-600">{facts(l)}</p>
                          <p className="text-sm text-neutral-600">
                            {l.callDue
                              ? `You promised to call ${nearDayLabel(l.callBackOn!, today)}`
                              : `Rang ${momentLabel(l.createdAt)}`}
                          </p>
                        </div>
                        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
                          <CallButton phone={l.phone} then={`/dashboard/leads/${l.id}`} variant={i === 0 ? 'next' : 'secondary'}>Call</CallButton>
                          <LinkButton href={`/dashboard/leads/${l.id}`} variant="secondary" size="sm">Open</LinkButton>
                        </div>
                      </Row>
                    ))}
                  </Rows>
                </Card>
              )}
            </section>
          )}

          <div className="grid items-start gap-6 lg:grid-cols-3">
            {groups.map((g) => {
              if (needle && g.leads.length === 0) return null
              const open = needle !== '' || all === g.key
              const shown = open ? g.leads : g.leads.slice(0, SHOWN)
              return (
                <section key={g.key}>
                  <h2 className="mb-2 font-display text-xl font-bold">
                    {g.title} <span className="font-sans text-sm font-semibold text-neutral-500">{g.leads.length}</span>
                  </h2>
                  <Card>
                    {g.leads.length === 0 && <p className="p-4 text-sm text-neutral-600">{g.empty}</p>}
                    <Rows>
                      {shown.map((l) => (
                        <LinkRow key={l.id} href={`/dashboard/leads/${l.id}`}>
                          <span className="min-w-0">
                            <span className="block font-semibold">{l.parentName ?? readablePhone(l.phone)}</span>
                            <span className="block text-sm text-neutral-600">
                              {g.key === 'later' ? `Call ${nearDayLabel(l.callBackOn!, today)}`
                                : g.key === 'won' ? (l.jobPostId ? 'Job made' : 'No job yet')
                                : l.lostReason ?? 'No reason written'}
                              {' · '}{facts(l)}
                            </span>
                          </span>
                        </LinkRow>
                      ))}
                    </Rows>
                    {shown.length < g.leads.length && (
                      <Link href={`/dashboard/leads?all=${g.key}`} className="flex min-h-12 items-center justify-center border-t border-neutral-200 text-sm font-semibold underline underline-offset-4">
                        Show all {g.leads.length}
                      </Link>
                    )}
                  </Card>
                </section>
              )
            })}
          </div>
        </>
      )}
    </PageShell>
  )
}

function facts(l: Lead): string {
  const from = l.schoolName ?? (l.source === 'flyer' ? 'Flyer' : null)
  return [l.grade, l.subject, l.area, from].filter(Boolean).join(' · ') || 'Only a phone number so far'
}
