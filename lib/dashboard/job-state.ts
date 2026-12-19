/**
 * What a live job is waiting for, if anything. PURE.
 *
 * One answer per job: two cards about the same job is one card too many.
 */

export type JobTally = {
  total: number
  /** Applied, not asked, and the job's rules allow them. */
  eligible: number
  /** Asked and not answered. */
  asked: number
  declined: number
  accepted: number
  lastAskedAt: string | null
  /** When it first went up, or when it was made if that is not known. */
  postedAt: string
  expiresAt: string | null
}

export type JobState =
  | 'present' | 'blocked' | 'nobody-said-yes' | 'no-applicants' | 'expired-job' | null

const HOUR = 3_600_000
export const ANSWER_HOURS = 24
export const QUIET_DAYS = 7

export function jobState(t: JobTally, now: Date): JobState {
  const since = (at: string) => now.getTime() - new Date(at).getTime()

  // Somebody said yes. Today already offers the hire.
  if (t.accepted > 0) return null

  const everAsked = t.asked + t.declined > 0
  if (t.total > 0 && !everAsked) return t.eligible > 0 ? 'present' : 'blocked'
  if (everAsked && (!t.lastAskedAt || since(t.lastAskedAt) >= ANSWER_HOURS * HOUR)) return 'nobody-said-yes'

  if (t.expiresAt && since(t.expiresAt) >= 0) return 'expired-job'
  if (t.total === 0 && since(t.postedAt) >= QUIET_DAYS * 24 * HOUR) return 'no-applicants'
  return null
}
