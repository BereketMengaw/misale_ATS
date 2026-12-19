import { requireOperator } from '@/lib/auth/operator'
import { redirect } from 'next/navigation'

export default async function CandidateRedirect({ params }: { params: Promise<{ id: string }> }) {
  await requireOperator()
  const { id } = await params
  redirect(`/dashboard/people/${id}`)
}
