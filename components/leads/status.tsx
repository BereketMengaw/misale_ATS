import { Badge, type Tone } from '@/components/ui/badge'
import { LEAD_STATUSES, type LeadStatus } from '@/lib/leads/types'

const TONE: Record<LeadStatus, Tone> = { new: 'blue', call_back: 'amber', won: 'solid-green', lost: 'faded' }

export function LeadBadge({ status, due = false }: { status: LeadStatus; due?: boolean }) {
  const label = due ? 'Call now' : LEAD_STATUSES.find((s) => s.value === status)?.label ?? status
  return <Badge tone={TONE[status]}>{label}</Badge>
}
