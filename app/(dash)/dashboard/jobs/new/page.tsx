import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { PageHeader, PageShell } from '@/components/ui'
import { JobForm } from './job-form'

export default async function NewJobPage() {
  await requireOperator()
  return (
    <PageShell width="narrow">
      <PageHeader
        back={{ href: '/dashboard/jobs', label: 'Jobs' }}
        title="New job"
        subtitle="Answer the fields; the post writes itself. You can edit it after."
      />
      <p className="rounded-md bg-neutral-100 px-3 py-2.5 text-sm">
        Is a parent on the phone?{' '}
        <Link href="/dashboard/leads/new" className="font-semibold underline underline-offset-4">Write the call down first</Link>.
        The job is then made from it, with the parent already on it.
      </p>
      <JobForm />
    </PageShell>
  )
}
