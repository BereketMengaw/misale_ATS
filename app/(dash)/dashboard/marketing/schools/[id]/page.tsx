import { requireOperator } from '@/lib/auth/operator'
import { notFound } from 'next/navigation'
import { costLabel } from '@/lib/marketing/results'
import { listSchools, loadMarketing } from '@/lib/marketing/service'
import { Priority } from '@/components/marketing/school-filter'
import { SchoolForm } from '@/components/marketing/school-form'
import { Badge, Card, PageHeader, PageShell } from '@/components/ui'
import { buttonClass } from '@/components/ui/styles'

export const dynamic = 'force-dynamic'

export default async function SchoolPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOperator()
  const id = Number((await params).id)
  const [schools, { schoolResults }] = await Promise.all([listSchools({ includeInactive: true }), loadMarketing()])
  const school = schools.find((s) => s.id === id)
  if (!school) notFound()
  const r = schoolResults.find((x) => x.schoolId === id)
  const web = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null)

  return (
    <PageShell width="narrow">
      <PageHeader
        back={{ href: '/dashboard/marketing/schools', label: 'Schools' }}
        title={school.name}
        aside={<><Priority value={school.priority} />{!school.active && <Badge tone="faded">Not used</Badge>}</>}
        subtitle={[school.area, school.subCity].filter(Boolean).join(', ') || 'No address yet'}
      />
      <div className="flex flex-wrap gap-2">
        <a href={school.mapUrl} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}>Open the map</a>
        {web(school.website) && <a href={web(school.website)!} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}>Website</a>}
        {web(school.sourceUrl) && <a href={web(school.sourceUrl)!} target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm')}>Where this came from</a>}
      </div>
      <Card className="p-4">
        <h2 className="mb-1 font-bold">What its flyers brought</h2>
        <p className="text-sm">
          {r
            ? `${r.leads} call${r.leads === 1 ? '' : 's'}, ${r.won} famil${r.won === 1 ? 'y' : 'ies'} won. Cost ${costLabel(r.costCents)}, ${costLabel(r.costPerLeadCents)} per call.`
            : 'Nothing yet. No approved flyers and no calls from this school.'}
        </p>
      </Card>
      <Card className="p-4 sm:p-5">
        <h2 className="mb-4 font-display text-xl font-bold">Details</h2>
        <SchoolForm school={school} />
        {school.confidence && <p className="mt-3 text-xs text-neutral-600">How sure the research was: {school.confidence}</p>}
      </Card>
    </PageShell>
  )
}
