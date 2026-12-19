import { requireOperator } from '@/lib/auth/operator'
import { redirect } from 'next/navigation'

/** Placements live inside the job they came from. Old links still work. */
export default async function PlacementsIndex() {
  await requireOperator()
  redirect('/dashboard/jobs?phase=filled')
}
