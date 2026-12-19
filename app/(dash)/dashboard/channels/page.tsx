import { requireOperator } from '@/lib/auth/operator'
import { redirect } from 'next/navigation'

/** Channels are setup, so they live under Settings now. Old links still work. */
export default async function ChannelsIndex() {
  await requireOperator()
  redirect('/dashboard/settings')
}
