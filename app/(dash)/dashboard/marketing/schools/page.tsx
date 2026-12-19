import { requireOperator } from '@/lib/auth/operator'
import { listSchools } from '@/lib/marketing/service'
import { SchoolList } from '@/components/marketing/school-list'
import { MarketingTabs } from '@/components/marketing/tabs'
import { toLine } from '@/components/marketing/to-line'
import { EmptyState, LinkButton, PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function SchoolsPage() {
  await requireOperator()
  const schools = await listSchools({ includeInactive: true })
  return (
    <PageShell>
      <PageHeader
        title="Schools"
        subtitle="Where flyers go. Tap a school to correct it."
        action={<LinkButton href="/dashboard/marketing/schools/new" variant="secondary">Add a school</LinkButton>}
      />
      <MarketingTabs active="schools" />
      {schools.length === 0 ? (
        <EmptyState action={<LinkButton href="/dashboard/marketing/schools/new" variant="next">Add a school</LinkButton>}>
          No schools yet. Add one here, or load the prepared list with npm run seed:schools.
        </EmptyState>
      ) : (
        <SchoolList schools={schools.map(toLine)} />
      )}
    </PageShell>
  )
}
