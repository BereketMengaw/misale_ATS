import { requireOperator } from '@/lib/auth/operator'
import { redirect } from 'next/navigation'
import { loadMarketing } from '@/lib/marketing/service'

export const dynamic = 'force-dynamic'

/** "Send flyers" from anywhere: straight to picking schools, in whichever campaign is running. */
export default async function SendFlyersPage() {
  await requireOperator()
  const { campaigns } = await loadMarketing()
  const running = campaigns.filter((c) => c.status === 'active')
  if (running.length === 0) redirect('/dashboard/marketing/new')
  if (running.length > 1) redirect('/dashboard/marketing')

  // Work that is picked but not sent comes before picking more.
  const [c] = running
  redirect(`/dashboard/marketing/${c.id}${c.counts.planned > 0 ? '' : '/pick'}`)
}
