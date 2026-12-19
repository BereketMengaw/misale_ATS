import { requireOperator } from '@/lib/auth/operator'
import { redirect } from 'next/navigation'

/** Candidates and parents share one section now. Old links still work. */
export default async function CandidatesIndex() {
  await requireOperator()
  redirect('/dashboard/people')
}
