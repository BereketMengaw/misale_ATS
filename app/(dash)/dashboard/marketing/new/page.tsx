import { requireOperator } from '@/lib/auth/operator'
import { addisToday } from '@/lib/plan/week'
import { CampaignForm } from '@/components/marketing/campaign-form'
import { PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function NewCampaignPage() {
  await requireOperator()
  const today = addisToday()
  const month = new Date(`${today}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return (
    <PageShell width="narrow">
      <PageHeader
        back={{ href: '/dashboard/marketing', label: 'Marketing' }}
        title="New campaign"
        subtitle="One round of flyers. Next you pick the schools and the worker."
      />
      <CampaignForm today={today} suggestion={`Flyers, ${month}`} />
    </PageShell>
  )
}
