import { requireOperator } from '@/lib/auth/operator'
import { SchoolForm } from '@/components/marketing/school-form'
import { PageHeader, PageShell } from '@/components/ui'

export default async function NewSchoolPage() {
  await requireOperator()
  return (
    <PageShell width="narrow">
      <PageHeader back={{ href: '/dashboard/marketing/schools', label: 'Schools' }} title="Add a school" subtitle="Only the name is needed." />
      <SchoolForm />
    </PageShell>
  )
}
