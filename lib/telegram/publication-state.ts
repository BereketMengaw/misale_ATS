/**
 * Where one job's post to one channel stands. PURE.
 *
 * A send is claimed (`sending_at`) before it goes. Telegram saying no ends the
 * claim. No answer leaves it, because the post may be there: sending again
 * would risk two, and nobody but a person looking at the channel can tell.
 */
export type PublicationState =
  | 'posted'
  | 'sending'
  /** It did not arrive. Safe to send again. */
  | 'failed'
  /** It may have arrived. He has to look before anything is sent again. */
  | 'unknown'
  /** A channel he posts to himself, and has not yet. */
  | 'by-hand'

export type PublicationRow = {
  method: string
  message_id: number | null
  posted_at: string | null
  sending_at: string | null
  error: string | null
}

/** Longer than any send can take, so a claim this old belongs to a run that died. */
const SENDING_MS = 60_000

export function publicationState(p: PublicationRow, now: Date = new Date()): PublicationState {
  if (p.message_id !== null || p.posted_at !== null) return 'posted'
  if (p.method === 'manual') return 'by-hand'
  if (p.sending_at === null) {
    // What an unanswered send left behind before claims existed.
    return p.error?.startsWith('Network request') ? 'unknown' : 'failed'
  }
  const age = now.getTime() - new Date(p.sending_at).getTime()
  return p.error === null && age < SENDING_MS ? 'sending' : 'unknown'
}

export const UNKNOWN_POST =
  'Telegram did not answer, so the post may or may not be there. Look at the channel.'

/** Why it is not posted, or null when there is nothing to explain. */
export function publicationReason(p: PublicationRow, state: PublicationState): string | null {
  if (state === 'unknown') return UNKNOWN_POST
  if (state === 'failed') return p.error ?? 'It was never sent.'
  return null
}
