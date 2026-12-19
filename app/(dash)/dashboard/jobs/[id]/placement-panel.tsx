import Link from '@/components/link'
import { formatEtb, split } from '@/lib/money/commission'
import { placementLabel } from '@/lib/ui/labels'
import type { Schedule } from '@/lib/placements/schedule'
import { Badge } from '@/components/ui'
import { dayLabel } from '@/components/day'
import { EndPlacementForm, ReplacementButton } from '@/components/jobs/ending'
import { LinkButton } from '@/components/ui'
import { END_REASONS } from '@/lib/placements/options'
import { ScheduleForm } from './schedule-form'

export type PlacementRow = {
  id: number
  status: string
  schedule: Schedule | null
  starts_on: string | null
  ends_on: string | null
  rate_amount: number | string
  commission_percent: number | string
  ended_reason: string | null
  candidates: unknown
  clients: unknown
}

/**
 * What was agreed once the tutor was hired. This used to be a page of its own
 * that repeated the job's tutor, parent and money split — the same three
 * numbers rendered twice, in two files.
 */
export function PlacementPanel({ placement, today, replacementJobId }: {
  placement: PlacementRow
  today: string
  /** The job already made to find this family somebody else. */
  replacementJobId: number | null
}) {
  const ended = placement.status === 'ended'
  const reason = END_REASONS.find((r) => r.value === placement.ended_reason)?.label
  const tutor = placement.candidates as { id: number; full_name: string | null; phone: string | null } | null
  const client = placement.clients as { full_name: string; phone: string | null } | null
  const money = split(Number(placement.rate_amount), Number(placement.commission_percent))
  const status = placementLabel(placement.status)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="text-sm text-neutral-600">
          Tutor keeps {formatEtb(money.netCents)} ETB · you keep {formatEtb(money.commissionCents)} ETB
        </span>
      </div>

      <dl className="space-y-1 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-neutral-500">Tutor</dt>
          <dd className="text-right">
            {tutor?.id ? (
              <Link href={`/dashboard/people/${tutor.id}`} className="inline-flex min-h-11 items-center underline underline-offset-2 lg:min-h-0">
                {tutor.full_name}
              </Link>
            ) : (
              '—'
            )}
            {tutor?.phone && ` · ${tutor.phone}`}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-neutral-500">Parent</dt>
          <dd className="text-right">{client ? `${client.full_name}${client.phone ? ` · ${client.phone}` : ''}` : '—'}</dd>
        </div>
      </dl>

      <div className="border-t border-neutral-100 pt-4">
        <p className="text-sm font-semibold">Agreed schedule</p>
        <p className="mb-3 text-xs text-neutral-500">
          A note of what was arranged. Nothing is sent and nobody is reminded.
        </p>
        <ScheduleForm
          placementId={placement.id}
          current={placement.schedule}
          startsOn={placement.starts_on}
          endsOn={placement.ends_on}
        />
      </div>

      <div className="space-y-3 border-t border-neutral-200 pt-4">
        {ended ? (
          <p className="text-sm">
            <span className="font-semibold">Ended{placement.ends_on && `, last day ${dayLabel(placement.ends_on)}`}.</span>{' '}
            {reason && `${reason}.`} No bills after that month.
          </p>
        ) : (
          <details>
            <summary className="min-h-11 py-2.5 text-sm font-semibold underline underline-offset-4">End placement</summary>
            <EndPlacementForm placementId={placement.id} today={today} />
          </details>
        )}
        {replacementJobId ? (
          <LinkButton href={`/dashboard/jobs/${replacementJobId}`} variant={ended ? 'next' : 'secondary'}>Open the replacement job</LinkButton>
        ) : (
          <div>
            <ReplacementButton placementId={placement.id} variant={ended ? 'next' : 'secondary'} />
            <p className="mt-1 text-xs text-neutral-600">Makes a new draft job for the same family. Nothing is posted yet.</p>
          </div>
        )}
      </div>
    </div>
  )
}
