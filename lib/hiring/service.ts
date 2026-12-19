import { InlineKeyboard, GrammyError } from 'grammy'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getBot } from '@/lib/bot/bot'
import { logMessage } from '@/lib/bot/log'
import { applicantsFor } from '@/lib/scoring/board'
import {
  cancelledPost, commissionAccepted, commissionDeclined, commissionOffer, filledPost,
  hired, notChosen, notChosenAfterShortlist, type JobSummary,
} from './messages'
import { introductionAm } from '@/lib/messaging/parent'
import { notReachedSentence, type NotReached } from '@/lib/action-state'
import { send, type Sent } from '@/lib/telegram/send'

export type Release = 'on_hire' | 'after_first_payment' | 'never'

async function contactRelease(): Promise<Release> {
  const { data } = await supabaseAdmin()
    .from('settings').select('value').eq('key', 'contact_release').maybeSingle()
    .throwOnError()
  const rule = (data?.value as { rule?: string } | null)?.rule
  return rule === 'on_hire' || rule === 'never' ? rule : 'after_first_payment'
}

type JobRow = JobSummary & {
  id: number
  commission_percent: number
  client_id: number | null
  status: string
}

async function loadJob(jobId: number): Promise<JobRow | null> {
  const { data } = await supabaseAdmin()
    .from('job_posts')
    .select('id, subject, grade, area, days_per_week, rate_amount, rate_period, commission_percent, client_id, status')
    .eq('id', jobId)
    .maybeSingle()
    .throwOnError()
  if (!data) return null
  return {
    id: data.id,
    subject: data.subject,
    grade: data.grade,
    area: data.area,
    daysPerWeek: data.days_per_week,
    rateAmount: Number(data.rate_amount),
    ratePeriod: data.rate_period,
    commission_percent: Number(data.commission_percent),
    client_id: data.client_id,
    status: data.status,
  }
}

/** Send, but never let one unreachable tutor stop the rest. */
async function tell(chatId: number | null, text: string, keyboard?: InlineKeyboard): Promise<Sent> {
  const sent = await send(chatId, text, keyboard ? { reply_markup: keyboard } : undefined)
  if (sent.ok) await logMessage({ direction: 'out', chatId, kind: 'hiring', payload: { text } })
  return sent
}

// ---------------------------------------------------------------------------
// Presenting: the 3, then the 5
// ---------------------------------------------------------------------------

export type PresentResult = {
  presented: number
  messaged: number
  reached: string[]
  notReached: NotReached[]
  error?: string
}

/**
 * Take the top N applicants who have not been presented yet, freeze their
 * scores into a batch, and ask each to accept the commission.
 *
 * A tutor counts as asked only once Telegram has taken the message. The rest go
 * back to 'applied', marked, and `again` asks those and nobody else.
 */
export async function presentBatch(
  jobId: number,
  size: number,
  operatorId: string | null,
  again = false,
): Promise<PresentResult> {
  const none = (error: string): PresentResult => ({ presented: 0, messaged: 0, reached: [], notReached: [], error })
  const job = await loadJob(jobId)
  if (!job) return none('Job not found.')

  const askable = (await applicantsFor(jobId)).filter((a) => !a.rank.excluded && a.status === 'applied')
  const eligible = askable.filter((a) => a.notReached === again)

  // Chosen, marked and recorded under one lock. Those messages cannot be
  // unsent, so only whoever the database gives back is messaged.
  const { data, error } = await supabaseAdmin().rpc('present_batch', {
    p_job_id: jobId,
    p_size: size,
    p_ranked: eligible.map((a) => ({ id: a.applicationId, score: a.rank.score, breakdown: a.rank.breakdown })),
    p_operator: operatorId,
    p_again: again,
  })
  if (error) return none(error.message)

  const { outcome, application_ids: ids } = (data as { outcome: string; application_ids: number[] }[])[0]
  if (outcome !== 'asked') {
    return none(
      outcome === 'just-asked' ? 'You asked tutors a moment ago. Wait a few seconds.'
      : outcome === 'closed' ? 'This job is not live.'
      : again ? 'Nobody is left to ask again.'
      : askable.length > 0 ? `Nobody new to ask. ${askable.length} could not be reached: ask them again, or call them.`
      : 'Nobody new to present.')
  }
  const chosen = eligible.filter((a) => ids.includes(a.applicationId))

  const offer = commissionOffer(job, job.commission_percent)
  // Together, so a Telegram that does not answer is waited for once.
  const results = await Promise.all(chosen.map(async (a) => ({
    a,
    sent: await tell(
      a.chatId,
      offer,
      new InlineKeyboard()
        .text('Accept', `comm:${a.applicationId}:yes`)
        .text('Decline', `comm:${a.applicationId}:no`),
    ),
  })))

  const reached = results.filter((r) => r.sent.ok).map((r) => r.a)
  const missed = results.filter((r) => !r.sent.ok).map((r) => r.a)
  const db = supabaseAdmin()
  if (reached.length > 0) {
    await db.from('applications').update({ not_reached_at: null })
      .in('id', reached.map((a) => a.applicationId)).throwOnError()
  }
  if (missed.length > 0) {
    // Unless they have answered already: a message can arrive without our knowing.
    await db.from('applications').update({ status: 'applied', not_reached_at: new Date().toISOString() })
      .in('id', missed.map((a) => a.applicationId)).eq('status', 'shortlisted').throwOnError()
  }

  return {
    presented: chosen.length,
    messaged: reached.length,
    reached: reached.map((a) => a.name),
    notReached: results.flatMap((r) => (r.sent.ok ? [] : [{ name: r.a.name, reason: r.sent.reason }])),
  }
}

// ---------------------------------------------------------------------------
// The tutor's answer
// ---------------------------------------------------------------------------

export async function recordCommissionDecision(
  applicationId: number,
  accepted: boolean,
): Promise<string | null> {
  const db = supabaseAdmin()

  const { data: app } = await db
    .from('applications')
    .select('id, job_post_id, status, not_reached_at')
    .eq('id', applicationId)
    .maybeSingle()
    .throwOnError()
  if (!app) return null

  // Once a job is decided, a late tap must not reopen anything.
  const job = await loadJob(app.job_post_id)
  if (!job || job.status !== 'open') return null
  // 'applied' and not reached: Telegram never confirmed it, yet here is the answer.
  if (app.status !== 'shortlisted' && !(app.status === 'applied' && app.not_reached_at)) return null

  const { data: recorded } = await db
    .from('applications')
    .update({
      status: accepted ? 'commission_agreed' : 'rejected',
      commission_at: accepted ? new Date().toISOString() : null,
      decided_at: new Date().toISOString(),
      not_reached_at: null,
    })
    .eq('id', applicationId)
    .in('status', ['shortlisted', 'applied'])
    .select('id')
    .throwOnError()
  if (!recorded.length) return null

  return accepted ? commissionAccepted(job) : commissionDeclined(job)
}

// ---------------------------------------------------------------------------
// The hire, and everything that has to follow it
// ---------------------------------------------------------------------------

export type HireResult = {
  ok: boolean
  error?: string
  postsEdited?: number
  postsFailed?: number
  toldShortlisted?: number
  toldOthers?: number
  parentMessage?: string
  /** The tutor who was hired. Absent when an earlier tap did it. */
  hiredName?: string
  /** Who was told, and who was not. The hired tutor comes first. */
  reached?: string[]
  notReached?: NotReached[]
  /** What did not finish after the hire itself was saved. Whole sentences. */
  problems?: string[]
}

export async function hireCandidate(applicationId: number, operatorId: string | null): Promise<HireResult> {
  const db = supabaseAdmin()

  const { data: app } = await db
    .from('applications')
    .select('id, job_post_id, candidate_id, status')
    .eq('id', applicationId)
    .maybeSingle()
    .throwOnError()
  if (!app) return { ok: false, error: 'Application not found.' }

  const job = await loadJob(app.job_post_id)
  if (!job) return { ok: false, error: 'Job not found.' }
  if (job.status !== 'open') return { ok: false, error: 'This job is already closed.' }

  const release = await contactRelease()

  const [{ data: candidate }, { data: client }] = await Promise.all([
    db.from('candidates').select('id, full_name, phone, telegram_id, chat_id, payout_account').eq('id', app.candidate_id).maybeSingle().throwOnError(),
    job.client_id
      ? db.from('clients').select('full_name, phone').eq('id', job.client_id).maybeSingle().throwOnError()
      : Promise.resolve({ data: null }),
  ])

  const parentName = client?.full_name?.split(' ')[0] ?? 'the family'

  const parentMessage = candidate
    ? buildParentIntro(candidate.full_name, candidate.phone, job, release)
    : undefined

  // 1. The hire, the placement with its figures frozen, and the parent's
  //    introduction in "To send": one transaction, won by one tap. Everything
  //    below messages people, so a second tap must stop here.
  const { scheduleForHire } = await import('@/lib/placements/service')
  const { data: hire, error: hireError } = await db.rpc('hire_application', {
    p_application_id: applicationId,
    p_schedule: await scheduleForHire(applicationId),
    p_introduction: parentMessage ?? null,
  })
  if (hireError) return { ok: false, error: hireError.message }

  const { outcome, placement_id: placementId } = (hire as { outcome: string; placement_id: number | null }[])[0]
  if (outcome === 'already') return { ok: true }
  if (outcome !== 'hired') return { ok: false, error: 'This job is already closed.' }

  // The hire is saved. From here one failed step must not stop the others.
  const problems: string[] = []
  const then = async (problem: string, work: () => Promise<void>) => {
    try {
      await work()
    } catch (err) {
      console.error('after the hire:', problem, err instanceof Error ? err.message : err)
      problems.push(problem)
    }
  }

  // 2. The pre-payment becomes a real debt here, not a sentence in a message.
  //     It used to exist only as words in `hired()` below, which meant nothing
  //     recorded who owed it or whether it ever arrived. Raised before the hire
  //     message goes out so the figure the tutor reads is the figure on the row.
  let prepaymentId: number | null = null
  await then('The pre-payment was not raised. Raise it on Money.', async () => {
    const { createPrepaymentForPlacement } = await import('@/lib/prepayments/service')
    const raised = await createPrepaymentForPlacement(placementId!)
    // An hourly placement with no schedule yet cannot be priced. It is picked
    // up from the Money page once the schedule is agreed; a hire must not fail
    // over it, and the tutor is not chased for a figure nobody has computed.
    if (raised.ok) prepaymentId = raised.prepaymentId
    else console.warn('pre-payment not raised at hire:', raised.reason)
  })

  // 3. Tell the tutor who got it, then where to send the pre-payment. The hire
  //     message quotes the figure and the deadline; on its own that is the old
  //     hand-sent message all over again, which had to end "call us for detail"
  //     because it never carried an account number.
  const told = await tell(
    candidate?.chat_id ?? null,
    hired(job, parentName, job.commission_percent, release, client?.phone ?? null),
  )
  const hiredName = candidate?.full_name ?? 'The tutor'
  const reached: string[] = told.ok ? [hiredName] : []
  const notReached: NotReached[] = told.ok ? [] : [{ name: hiredName, reason: told.reason }]
  if (!told.ok) {
    problems.push(
      `${hiredName} was not told (${told.reason}). Call them.` +
      (prepaymentId !== null ? ' They were not asked for the pre-payment either: ask from Money.' : ''))
  }

  if (told.ok && prepaymentId !== null) {
    const owed = prepaymentId
    const problem = 'The tutor was not asked for the pre-payment. Ask from Money.'
    await then(problem, async () => {
      const { notifyPrepayment } = await import('@/lib/prepayments/service')
      const asked = await notifyPrepayment(owed)
      if (!asked.ok) throw new Error(asked.reason)
    })
  }

  // And where THEY are paid. Asked now, while there is a reason to ask —
  // `payouts` has always known what a tutor is owed and never where to send
  // it, which left the operator remembering it or asking by hand.
  if (told.ok && candidate?.chat_id && !candidate.payout_account) {
    const { askForPayoutDetails } = await import('@/lib/bot/flows/payout')
    if (!(await askForPayoutDetails(candidate.telegram_id, candidate.chat_id))) {
      problems.push(`${hiredName} was not asked where to be paid. Add it on their page.`)
    }
  }

  // 4. Close out everyone else. Nobody is left waiting on a reply that never comes.
  let toldShortlisted = 0
  let toldOthers = 0

  await then('Some other applicants were not told.', async () => {
    const { data: others } = await db
      .from('applications')
      .select('id, status, candidates(full_name, chat_id)')
      .eq('job_post_id', job.id)
      .neq('id', applicationId)
      .throwOnError()

    const missed: NotReached[] = []
    const closeOne = async (other: (typeof others)[number]) => {
      const who = other.candidates as unknown as { full_name: string | null; chat_id: number | null } | null
      const name = who?.full_name ?? 'Unnamed'
      const wasShortlisted = other.status === 'shortlisted' || other.status === 'commission_agreed'

      const sent = await tell(who?.chat_id ?? null, wasShortlisted ? notChosenAfterShortlist(job) : notChosen(job))
      if (sent.ok) {
        wasShortlisted ? toldShortlisted++ : toldOthers++
        reached.push(name)
      } else {
        missed.push({ name, reason: sent.reason })
      }

      const { error } = await db
        .from('applications')
        .update({
          status: wasShortlisted ? 'rejected' : 'pooled',
          closed_message_at: sent.ok ? new Date().toISOString() : null,
        })
        .eq('id', other.id)
      if (error) console.error(`application ${other.id} was told but not closed`, error.message)
    }
    // A few at a time: one by one, a Telegram that does not answer costs ten seconds each.
    for (let i = 0; i < others.length; i += 10) await Promise.all(others.slice(i, i + 10).map(closeOne))
    if (missed.length > 0) problems.push(`Not chosen, and not told: ${notReachedSentence(missed)}`)
    notReached.push(...missed)
  })

  // 5. Rewrite every channel post in place: it keeps its views and position.
  const posts = await markPostsFilled(job.id)
  if (posts.postsFailed > 0) problems.push('Some channel posts still look open. Change them by hand.')
  await then('Could not check for channel posts the bot cannot change.', async () => {
    const { data: unseen } = await db
      .from('post_publications').select('channels(title)')
      .eq('job_post_id', job.id).eq('method', 'bot').is('message_id', null)
      .or('posted_at.not.is.null,sending_at.not.is.null').throwOnError()
    const where = unseen.map((p) => (p.channels as unknown as { title: string } | null)?.title).filter(Boolean)
    if (where.length > 0) problems.push(`The bot cannot change the post in ${where.join(', ')}. Change it by hand.`)
  })

  return {
    ok: true,
    ...posts,
    toldShortlisted,
    toldOthers,
    parentMessage,
    hiredName,
    reached,
    notReached,
    problems,
  }
}

/**
 * The introduction for a parent who was added after the hire. Once per
 * placement: the database refuses a second, so this is safe to repeat.
 */
export async function queueIntroduction(placementId: number): Promise<boolean> {
  const db = supabaseAdmin()

  const { data: p } = await db
    .from('placements')
    .select('id, job_post_id, status, contacts_released_at, candidates(full_name, phone), clients(id, full_name, phone)')
    .eq('id', placementId)
    .maybeSingle()
    .throwOnError()
  if (!p || p.status === 'ended') return false

  const tutor = p.candidates as unknown as { full_name: string | null; phone: string | null } | null
  const client = p.clients as unknown as { id: number; full_name: string; phone: string | null } | null
  const job = await loadJob(p.job_post_id)
  if (!tutor || !client || !job) return false

  const release = p.contacts_released_at ? 'on_hire' : await contactRelease()
  const { error } = await db.from('outbox').insert({
    purpose: 'introduction',
    recipient: client.full_name,
    phone: client.phone,
    body: buildParentIntro(tutor.full_name, tutor.phone, job, release),
    client_id: client.id,
    placement_id: p.id,
  })
  return !error || error.code === '23505'
}

/** Amharic: this is the one message in the system a family actually reads. */
function buildParentIntro(
  tutorName: string | null,
  tutorPhone: string | null,
  job: JobSummary,
  release: Release,
): string {
  return introductionAm(
    tutorName ?? 'አስተማሪዎ',
    tutorPhone,
    { subject: job.subject, grade: job.grade, area: job.area, daysPerWeek: job.daysPerWeek },
    release === 'on_hire',
  )
}

type PostsResult = { postsEdited: number; postsFailed: number }

export const markPostsFilled = (jobId: number): Promise<PostsResult> => rewritePosts(jobId, filledPost)

/**
 * Rewrite each channel post and take the Apply button off. Editing in place
 * keeps the post's views and position; deleting and reposting loses both.
 */
async function rewritePosts(jobId: number, rewrite: (body: string) => string): Promise<PostsResult> {
  const db = supabaseAdmin()

  const [{ data: job, error: jobError }, { data: publications, error }] = await Promise.all([
    db.from('job_posts').select('body').eq('id', jobId).maybeSingle(),
    db
      .from('post_publications')
      .select('id, message_id, channels(chat_id)')
      .eq('job_post_id', jobId)
      .not('message_id', 'is', null),
  ])
  if (jobError || error) {
    // Not knowing is a failure. "Nothing to change" would leave the posts open.
    console.error('could not read the channel posts', (jobError ?? error)!.message)
    return { postsEdited: 0, postsFailed: 1 }
  }
  if (!job || !publications.length) return { postsEdited: 0, postsFailed: 0 }

  const body = rewrite(job.body)
  let postsEdited = 0
  let postsFailed = 0

  for (const p of publications) {
    const chatId = (p.channels as unknown as { chat_id: number | null } | null)?.chat_id
    if (!chatId || !p.message_id) continue

    try {
      const bot = await getBot()
      await bot.api.editMessageText(chatId, p.message_id, body, { reply_markup: undefined })
      await db.from('post_publications').update({ closed_at: new Date().toISOString() }).eq('id', p.id)
      postsEdited++
    } catch (err) {
      const detail = err instanceof GrammyError ? err.description : String(err)
      // "message is not modified" means it already carries the banner — not a failure.
      if (detail.includes('not modified')) {
        postsEdited++
      } else {
        console.error('could not rewrite a closed post', detail)
        await db.from('post_publications').update({ error: detail }).eq('id', p.id)
        postsFailed++
      }
    }
  }

  return { postsEdited, postsFailed }
}

// ---------------------------------------------------------------------------
// Closing a job nobody was hired for
// ---------------------------------------------------------------------------

export type CloseResult =
  | { ok: true; postsEdited: number; postsFailed: number; byHand: number; waiting: number }
  | { ok: false; error: string }

/**
 * Close without a hire. Running it again on a job closed this way only retries
 * the channel posts, which is what to do when Telegram failed the first time.
 */
export async function closeJobWithReason(jobId: number, reason: string): Promise<CloseResult> {
  const db = supabaseAdmin()

  const { data: closed, error } = await db
    .from('job_posts')
    .update({ status: 'closed_cancelled', close_reason: reason, closed_at: new Date().toISOString() })
    .eq('id', jobId)
    .in('status', ['draft', 'open', 'expired'])
    .select('id')
  if (error) return { ok: false, error: error.message }

  if (!closed?.length) {
    const { data: job } = await db.from('job_posts').select('status').eq('id', jobId).maybeSingle().throwOnError()
    if (!job) return { ok: false, error: 'That job was not found.' }
    if (job.status !== 'closed_cancelled') return { ok: false, error: 'A tutor was hired, so this job is already closed.' }
  }

  const posts = await rewritePosts(jobId, cancelledPost)

  const [{ count: byHand }, { count: waiting }] = await Promise.all([
    db.from('post_publications').select('id', { count: 'exact', head: true })
      .eq('job_post_id', jobId).is('message_id', null)
      // Including one Telegram never answered about, which may be up.
      .or('posted_at.not.is.null,sending_at.not.is.null').throwOnError(),
    db.from('applications').select('id', { count: 'exact', head: true })
      .eq('job_post_id', jobId).in('status', ['shortlisted', 'presented', 'commission_agreed']).throwOnError(),
  ])
  return { ok: true, ...posts, byHand: byHand ?? 0, waiting: waiting ?? 0 }
}
