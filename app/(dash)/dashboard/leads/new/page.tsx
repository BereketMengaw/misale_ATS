import { requireOperator } from '@/lib/auth/operator'
import { leadChoices } from '@/components/leads/choices'
import { LeadForm } from '@/components/leads/lead-form'
import { PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function NewLeadPage() {
  await requireOperator()
  const choices = await leadChoices()
  return (
    <PageShell width="narrow">
      <PageHeader
        back={{ href: '/dashboard/leads', label: 'Leads' }}
        title="New call"
        subtitle="Only the phone number is needed. Save any time."
      />
      <LeadForm {...choices} />
    </PageShell>
  )
}
