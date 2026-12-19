import { requireOperator } from '@/lib/auth/operator'
import { notFound, redirect } from 'next/navigation'
import { costLabel } from '@/lib/marketing/results'
import { listSchools, listWorkers, loadCampaign } from '@/lib/marketing/service'
import { addisToday } from '@/lib/plan/week'
import { SchoolPick } from '@/components/marketing/school-pick'
import { toLine } from '@/components/marketing/to-line'
import { WorkerForm } from '@/components/marketing/worker-form'
import { Card, EmptyState, LinkButton, PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function PickSchoolsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOperator()
  const id = Number((await params).id)
  if (!Number.isSafeInteger(id) || id < 1) notFound()

  const [detail, free, workers, every] = await Promise.all([
    loadCampaign(id), listSchools({ freeInCampaign: id }), listWorkers(), listSchools(),
  ])
  if (!detail) notFound()
  const { campaign } = detail
  if (campaign.status !== 'active') redirect(`/dashboard/marketing/${id}`)
  const active = workers.filter((w) => w.active)

  return (
    <PageShell>
      <PageHeader
        back={{ href: `/dashboard/marketing/${id}`, label: campaign.name }}
        title="Pick schools"
        subtitle={`${campaign.flyersPerSchool} flyers and ${costLabel(campaign.payPerSchoolCents)} for each school.`}
      />
      {every.length === 0 ? (
        <EmptyState action={<LinkButton href="/dashboard/marketing/schools/new" variant="next">Add a school</LinkButton>}>
          There are no schools to pick from yet.
        </EmptyState>
      ) : active.length === 0 ? (
        <Card className="p-4 sm:p-5">
          <h2 className="text-lg font-bold">First, who hands out the flyers?</h2>
          <p className="mb-4 text-sm text-neutral-600">Add one worker, then pick their schools.</p>
          <WorkerForm next />
        </Card>
      ) : (
        <SchoolPick
          campaignId={id} flyers={campaign.flyersPerSchool} payCents={campaign.payPerSchoolCents}
          schools={free.map(toLine)} today={addisToday()}
          workers={active.map((w) => ({ id: w.id, name: w.fullName, linked: w.linked }))}
        />
      )}
    </PageShell>
  )
}
