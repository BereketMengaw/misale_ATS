import { markPostThere, retryPost } from '@/app/(dash)/dashboard/jobs/actions'
import { ActionForm } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import type { Size, Variant } from '@/components/ui/styles'

/**
 * One post that is not in its channel. When Telegram never answered, only he
 * can tell whether it arrived, so there he gets both answers and nothing else.
 */
export function FailedPostActions({ jobId, channelId, channel, unsure, attempt, variant, size, keep = false }: {
  jobId: number; channelId: number; channel: string; unsure: boolean; attempt: string | null
  variant: Variant; size: Size; keep?: boolean
}) {
  const fields = { id: jobId, channelId }
  if (!unsure) {
    return (
      <ActionForm action={retryPost} fields={fields} keep={keep}>
        <Button variant={variant} size={size} pendingLabel="Posting…">Post again</Button>
      </ActionForm>
    )
  }
  return (
    <div className="flex flex-wrap gap-2">
      <ActionForm action={markPostThere} fields={fields} keep={keep}>
        <Button variant={variant} size={size} pendingLabel="Saving…">It is there</Button>
      </ActionForm>
      <ActionForm action={retryPost} fields={attempt ? { ...fields, attempt } : fields} keep={keep}>
        <Button
          variant="secondary" size={size} pendingLabel="Posting…"
          confirm={`Post it again in ${channel}? Do this only after you looked and the post is not there. If it is there, people will see it twice.`}
        >
          Not there, post again
        </Button>
      </ActionForm>
    </div>
  )
}
