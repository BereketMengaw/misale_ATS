import Link from '@/components/link'
import { FailedPostActions } from '@/components/jobs/failed-post'
import { ApproveAndPost } from '@/components/jobs/closing'
import { Badge, type Tone } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { CopyBox } from '@/components/ui/copy-box'
import { manualPackFor, type ChannelPost } from '@/lib/telegram/publish'
import type { PublicationState } from '@/lib/telegram/publication-state'
import { markManualPosted } from '../actions'

const LOOK: Record<PublicationState, { tone: Tone; label: string }> = {
  posted: { tone: 'green', label: 'Posted' },
  sending: { tone: 'blue', label: 'Being posted' },
  failed: { tone: 'red', label: 'Not posted' },
  unknown: { tone: 'amber', label: 'Check it' },
  'by-hand': { tone: 'amber', label: 'You post it' },
}

/** Every channel with what really happened there, and the one tap that fixes it. */
export async function PublishPanel({ jobId, approved, live, posts, channels }: {
  jobId: number
  approved: boolean
  /** Still looking for a tutor. Afterwards nothing is posted or retried. */
  live: boolean
  posts: ChannelPost[]
  channels: { id: number; title: string; kind: string }[]
}) {
  const sentTo = new Set(posts.map((p) => p.channelId))
  const available = channels.filter((c) => !sentTo.has(c.id))
  const packs = new Map(await Promise.all(
    posts.filter((p) => p.state === 'by-hand' && live)
      .map(async (p) => [p.publicationId, await manualPackFor(p.publicationId)] as const),
  ))
  const allPosted = posts.length > 0 && posts.every((p) => p.state === 'posted')

  return (
    <div className="space-y-4">
      {posts.length > 0 && (
        <ul className="space-y-3">
          {posts.map((p) => {
            const pack = packs.get(p.publicationId)
            return (
              <li key={p.publicationId} className="space-y-2 rounded-md border border-neutral-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{p.channel}</p>
                  <Badge tone={LOOK[p.state].tone}>{LOOK[p.state].label}</Badge>
                </div>
                <p className="text-xs text-neutral-600">
                  {p.postedAt && `${new Date(p.postedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Addis_Ababa' })} · `}
                  {p.applyCount} {p.applyCount === 1 ? 'apply tap' : 'apply taps'}
                </p>
                {p.reason && <p className={`text-sm ${p.state === 'failed' ? 'text-red-800' : 'text-amber-900'}`}>{p.reason}</p>}
                {live && approved && (p.state === 'failed' || p.state === 'unknown') && (
                  <FailedPostActions
                    jobId={jobId} channelId={p.channelId} channel={p.channel}
                    unsure={p.state === 'unknown'} attempt={p.attempt} variant="primary" size="sm" keep
                  />
                )}
                {pack && <CopyBox text={pack} />}
                {live && p.state === 'by-hand' && (
                  <form action={markManualPosted}>
                    <input type="hidden" name="id" value={jobId} />
                    <input type="hidden" name="publicationId" value={p.publicationId} />
                    <Button variant="secondary" size="sm" pendingLabel="Saving…">Mark as posted</Button>
                  </form>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {live && !approved && <p className="text-sm text-neutral-600">Approve the post before publishing it.</p>}

      {live && approved && available.length > 0 && (
        <ApproveAndPost jobId={jobId} channels={available} label={posts.length > 0 ? 'Post to these too' : 'Post it'} />
      )}

      {live && approved && available.length === 0 && (
        channels.length === 0 ? (
          <p className="text-sm text-neutral-600">
            No active channels yet.{' '}
            <Link href="/dashboard/settings" className="underline underline-offset-2">Add one</Link>.
          </p>
        ) : allPosted && <p className="text-sm text-neutral-600">It is in every active channel.</p>
      )}
    </div>
  )
}
