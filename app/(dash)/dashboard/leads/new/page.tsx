import { requireOperator } from '@/lib/auth/operator'
import { redirect } from 'next/navigation'
import { loadLeads } from '@/lib/leads/service'
import { leadPhone } from '@/lib/leads/to-job'
import { leadChoices } from '@/components/leads/choices'
import { LeadForm } from '@/components/leads/lead-form'
import { PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireOperator()
  const { saved } = await searchParams

  // Just saved: go straight to that lead, where the next step is.
  if (saved) {
    const phone = leadPhone(saved)
    const { leads } = await loadLeads()
    const newest = leads.filter((l) => l.phone === phone).sort((a, b) => b.id - a.id)[0]
    redirect(newest ? `/dashboard/leads/${newest.id}?saved=1` : '/dashboard/leads')
  }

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
