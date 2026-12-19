import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { costLabel } from '@/lib/marketing/results'
import { loadMarketing } from '@/lib/marketing/service'
import type { Campaign } from '@/lib/marketing/types'
import { dayLabel } from '@/components/day'
import { Icon } from '@/components/icon'
import { MarketingTabs } from '@/components/marketing/tabs'
import { Badge, Card, EmptyState, LinkButton, PageHeader, PageShell, Table, Td, Th, Thead, Tr } from '@/components/ui'

export const dynamic = 'force-dynamic'

const TOP = 10

export default async function MarketingPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requireOperator()
  const { all } = await searchParams
  const { campaigns, workers, toReview, schoolResults } = await loadMarketing()

  const owed = workers.filter((w) => w.pay.owedCents > 0)
  const owedCents = owed.reduce((t, w) => t + w.pay.owedCents, 0)
  const results = all ? schoolResults : schoolResults.slice(0, TOP)
  const busy = toReview.length > 0 || owed.length > 0

  return (
    <PageShell>
      <PageHeader
        title="Marketing"
        subtitle="Flyers at schools, and the calls they bring."
        action={<LinkButton href="/dashboard/marketing/new" variant={busy || campaigns.length === 0 ? 'secondary' : 'primary'}>New campaign</LinkButton>}
      />
      <MarketingTabs active="overview" waiting={toReview.length} />

      {toReview.length > 0 ? (
        <Card tone="next" className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="font-display text-2xl font-bold">{toReview.length} photo{toReview.length === 1 ? '' : 's'} to check</p>
          <LinkButton href="/dashboard/marketing/review" variant="next" size="lg" className="w-full sm:w-auto">Check photos</LinkButton>
        </Card>
      ) : owed.length > 0 && (
        <Card tone="next" className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="font-display text-2xl font-bold">You owe {owed.length === 1 ? owed[0].fullName : `${owed.length} workers`} {costLabel(owedCents)}</p>
          <LinkButton href="/dashboard/marketing/workers" variant="next" size="lg" className="w-full sm:w-auto">Pay</LinkButton>
        </Card>
      )}

      <section>
        <h2 className="mb-2 font-display text-xl font-bold">Campaigns</h2>
        {campaigns.length === 0 ? (
          <EmptyState action={<LinkButton href="/dashboard/marketing/new" variant="next">Start your first campaign</LinkButton>}>
            No campaigns yet. A campaign is one round of flyers: pick schools, send a worker, check
            the photos, and see which schools make the phone ring.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {campaigns.map((c) => <li key={c.id}><CampaignCard campaign={c} /></li>)}
          </ul>
        )}
      </section>

      <section>
        <h2 className="font-display text-xl font-bold">Which schools bring parents</h2>
        <p className="mb-2 text-sm text-neutral-600">Cost is what you pay the workers. Printing is not counted.</p>
        {schoolResults.length === 0 ? (
          <EmptyState>
            Nothing to compare yet. When a parent calls, pick their school on the call form, and it is counted here.
          </EmptyState>
        ) : (
          <Card className="p-4">
            <Table>
              <Thead>
                <Th>School</Th><Th align="right">Calls</Th><Th align="right">Families won</Th>
                <Th align="right">Cost</Th><Th align="right">Cost per call</Th><Th align="right">Cost per family</Th>
              </Thead>
              <tbody className="block lg:table-row-group">
                {results.map((r) => (
                  <Tr key={r.schoolId}>
                    <Td lead>
                      <Link href={`/dashboard/marketing/schools/${r.schoolId}`} className="underline-offset-4 hover:underline">{r.schoolName}</Link>
                      {r.subCity && <span className="block text-sm font-normal text-neutral-600">{r.subCity}</span>}
                    </Td>
                    <Td align="right" label="Calls">{r.leads}</Td>
                    <Td align="right" label="Families won">{r.won}</Td>
                    <Td align="right" label="Cost">{costLabel(r.costCents)}</Td>
                    <Td align="right" label="Cost per call">{costLabel(r.costPerLeadCents)}</Td>
                    <Td align="right" label="Cost per family">{costLabel(r.costPerWonCents)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {results.length < schoolResults.length && (
              <Link href="/dashboard/marketing?all=1" className="mt-2 flex min-h-11 items-center justify-center text-sm font-semibold underline underline-offset-4">
                Show all {schoolResults.length}
              </Link>
            )}
          </Card>
        )}
      </section>
    </PageShell>
  )
}

function CampaignCard({ campaign: c }: { campaign: Campaign }) {
  const total = Object.entries(c.counts).reduce((t, [k, n]) => (k === 'cancelled' ? t : t + n), 0)
  const done = c.counts.approved
  return (
    <Link href={`/dashboard/marketing/${c.id}`} className="block h-full rounded-xl border border-neutral-200 bg-white p-4 hover:border-ink">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2 text-lg font-bold leading-snug">
            {c.name} <Badge tone={c.status === 'active' ? 'green' : 'faded'}>{c.status === 'active' ? 'Running' : 'Finished'}</Badge>
          </span>
          <span className="block text-sm text-neutral-600">
            {dayLabel(c.startsOn)}{c.endsOn && ` to ${dayLabel(c.endsOn)}`}
          </span>
        </span>
        <Icon name="arrow" size={18} className="mt-1 text-neutral-500" />
      </span>
      {total === 0 ? (
        <span className="mt-3 block text-sm font-semibold">No schools yet. Open it and pick some.</span>
      ) : (
        <>
          <span className="mt-3 block h-2 overflow-hidden rounded-full bg-neutral-200" aria-hidden="true">
            <span className="block h-full bg-green-700" style={{ width: `${(done / total) * 100}%` }} />
          </span>
          <span className="mt-1.5 block text-sm">{done} of {total} school{total === 1 ? '' : 's'} done</span>
        </>
      )}
      <span className="mt-3 grid grid-cols-3 gap-2 border-t border-neutral-200 pt-3 text-sm">
        <Figure label="Calls" value={String(c.result.leads)} />
        <Figure label="Families" value={String(c.result.won)} />
        <Figure label="Per call" value={costLabel(c.result.costPerLeadCents)} />
      </span>
    </Link>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <span className="block text-xs text-neutral-600">{label}</span>
      <span className="block font-bold tabular-nums">{value}</span>
    </span>
  )
}
