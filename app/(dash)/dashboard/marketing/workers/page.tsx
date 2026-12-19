import { requireOperator } from '@/lib/auth/operator'
import { costLabel } from '@/lib/marketing/results'
import { loadMarketing } from '@/lib/marketing/service'
import { readablePhone } from '@/components/phone'
import { PayForm } from '@/components/marketing/pay-form'
import { ShareLink } from '@/components/marketing/share-link'
import { MarketingTabs } from '@/components/marketing/tabs'
import { EditWorkerForm, WorkerForm } from '@/components/marketing/worker-form'
import { Badge, Card, PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function WorkersPage() {
  await requireOperator()
  const { workers, toReview } = await loadMarketing()
  // Whoever is owed money comes first: that is what this page is opened for.
  const list = [...workers].sort((a, b) => b.pay.owedCents - a.pay.owedCents)
  const firstOwed = list.find((w) => w.pay.owedCents > 0)?.id

  return (
    <PageShell width="narrow">
      <PageHeader title="Flyer workers" subtitle="People who hand out flyers. Work and answers reach them in Telegram." />
      <MarketingTabs active="workers" waiting={toReview.length} />

      {list.map((w) => (
        <Card key={w.id} id={`worker-${w.id}`} className="p-4 target:ring-2 target:ring-ink sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
                {w.fullName}
                {!w.active ? <Badge tone="faded">Not working now</Badge>
                  : w.linked ? <Badge tone="green">On Telegram</Badge>
                  : <Badge tone="amber">Link not opened</Badge>}
              </h2>
              {w.phone
                ? <a href={`tel:${w.phone}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">{readablePhone(w.phone)}</a>
                : <p className="text-sm text-neutral-600">No phone number</p>}
            </div>
            {w.pay.owedCents > 0 && <div className="sm:text-right">
              <p className="text-sm text-neutral-600">You owe</p>
              <p className="font-display text-2xl font-bold tabular-nums">{costLabel(w.pay.owedCents)}</p>
            </div>}
          </div>

          <p className="text-sm text-neutral-600">
            {w.pay.owedSchools} school{w.pay.owedSchools === 1 ? '' : 's'} to pay
            {' · '}{w.pay.inReviewSchools} photo{w.pay.inReviewSchools === 1 ? '' : 's'} to check
            {' · '}{costLabel(w.pay.paidCents)} paid so far
          </p>

          {w.active && !w.linked && (
            <div className="mt-4 border-t border-neutral-200 pt-4">
              <p className="mb-2 text-sm">
                <span className="font-semibold">Send {w.fullName} this link.</span> Work can only be sent after they tap it. It is only for them.
              </p>
              {w.inviteLink
                ? <ShareLink link={w.inviteLink} name={w.fullName} />
                : <p className="text-sm text-red-800">Telegram did not answer, so the link cannot be shown. Reload this page in a minute.</p>}
            </div>
          )}

          <div className={w.pay.owedCents > 0 ? 'mt-4 border-t border-neutral-200 pt-4' : 'mt-2'}>
            <PayForm workerId={w.id} name={w.fullName} owedCents={w.pay.owedCents} owed={costLabel(w.pay.owedCents)} next={w.id === firstOwed} />
          </div>
          <EditWorkerForm worker={w} />
        </Card>
      ))}

      <Card className="p-4 sm:p-5">
        <h2 className="text-lg font-bold">Add a worker</h2>
        <p className="mb-4 text-sm text-neutral-600">
          {list.length === 0 ? 'Nobody yet. Add the first person, then share their link.' : 'After this, share their link with them.'}
        </p>
        <WorkerForm next={list.length === 0} />
      </Card>
    </PageShell>
  )
}
