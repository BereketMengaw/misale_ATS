import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { costLabel } from '@/lib/marketing/results'
import { loadMarketing } from '@/lib/marketing/service'
import { dayLabel } from '@/components/day'
import { ReviewQueue } from '@/components/marketing/review-queue'
import { MarketingTabs } from '@/components/marketing/tabs'
import { PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  await requireOperator()
  const only = Number((await searchParams).campaign) || null
  const { toReview } = await loadMarketing()
  const mine = only ? toReview.filter((a) => a.campaignId === only) : toReview
  const elsewhere = toReview.length - mine.length

  return (
    <PageShell width="narrow">
      <PageHeader title="Check photos" />
      <MarketingTabs active="review" waiting={toReview.length} />
      <ReviewQueue
        key={only ?? 'all'}
        photos={mine.map((a) => ({
          id: a.id, school: a.schoolName, place: [a.schoolArea, a.schoolSubCity].filter(Boolean).join(', '),
          mapUrl: a.mapUrl, worker: a.workerName, campaign: a.campaignName, flyers: a.flyersPlanned,
          day: dayLabel(a.plannedOn), pay: costLabel(a.payCents), photoUrl: a.photoUrl,
        }))}
      />
      {elsewhere > 0 && (
        <Link href="/dashboard/marketing/review" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
          {elsewhere} more in other campaigns
        </Link>
      )}
    </PageShell>
  )
}
