import { requireOperator } from '@/lib/auth/operator'
import { InlineKeyboard, GrammyError } from 'grammy'
import { botUsername, getBot } from '@/lib/bot/bot'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { applyLink } from '@/lib/jobs/apply-link'
import { fitsTelegram, manualPack } from '@/lib/jobs/post-body'
import { allRows } from '@/lib/supabase/rows'
import {
  publicationReason, publicationState, UNKNOWN_POST, type PublicationRow, type PublicationState,
} from './publication-state'
import { send } from './send'

export function applyButton(url: string): InlineKeyboard {
  return new InlineKeyboard().url('Apply', url)
}

export type ChannelCheck = {
  ok: boolean
  detail: string
  chatId?: number
  title?: string
  username?: string | null
}

/**
 * Can the bot actually post here? Asked before the first publish rather than
 * discovered by a failed send, and re-asked from the channels page.
 */
export async function checkChannel(target: string): Promise<ChannelCheck> {
  // getBot() reads the token and calls getMe, so it can throw. Keep it inside
  // the try: a thrown error here escapes the server action and the operator
  // sees a blank failure instead of the reason.
  try {
    const bot = await getBot()
    const trimmed = target.trim()
    const chatRef = /^-?\d+$/.test(trimmed) ? Number(trimmed) : `@${trimmed.replace(/^@/, '')}`

    const chat = await bot.api.getChat(chatRef)
    if (chat.type !== 'channel' && chat.type !== 'supergroup' && chat.type !== 'group') {
      return { ok: false, detail: `That is a ${chat.type} chat — jobs go to a channel or a group.` }
    }

    const member = await bot.api.getChatMember(chat.id, bot.botInfo.id)
    const where = { chatId: chat.id, title: chat.title }
    const username = 'username' in chat ? (chat.username ?? null) : null

    if (member.status === 'left' || member.status === 'kicked') {
      return { ok: false, ...where, detail: `The bot is not in this ${chat.type}.` }
    }

    if (chat.type === 'channel') {
      // Only channels have posting rights: a channel admin without
      // can_post_messages genuinely cannot send.
      if (member.status !== 'administrator') {
        return { ...where, ok: false, detail: `The bot is "${member.status}" here, not an administrator.` }
      }
      if (member.can_post_messages === false) {
        return { ...where, ok: false, detail: 'Admin, but without "Post messages" permission.' }
      }
      return { ...where, username, ok: true, detail: 'Bot is an admin and can post.' }
    }

    // Groups: any member may post unless the group restricts it, and
    // can_post_messages does not exist here — reading it would always be undefined.
    if (member.status === 'restricted' && member.can_send_messages === false) {
      return { ...where, ok: false, detail: 'The bot is restricted from sending messages here.' }
    }

    return {
      ...where,
      username,
      ok: true,
      detail:
        member.status === 'administrator'
          ? 'Bot is an admin and can post.'
          : 'Bot is a member and can post. Make it an admin so its posts are not deleted.',
    }
  } catch (err) {
    const message =
      err instanceof GrammyError ? err.description : err instanceof Error ? err.message : String(err)
    return { ok: false, detail: message }
  }
}

type JobRow = { id: number; body: string; status: string; approved_at: string | null }
type ChannelRow = { id: number; title: string; chat_id: number | null; kind: string; active: boolean }

export type PublishOutcome = {
  channelId: number
  channelTitle: string
  /** True only when it is there, or is his to post by hand. */
  ok: boolean
  method: 'bot' | 'manual'
  state: PublicationState
  detail: string
}

async function loadJob(jobId: number): Promise<JobRow | null> {
  const { data } = await supabaseAdmin()
    .from('job_posts').select('id, body, status, approved_at').eq('id', jobId)
    .maybeSingle<JobRow>().throwOnError()
  // A closed job has nobody to apply to.
  return data && ['draft', 'open'].includes(data.status) ? data : null
}

/** Names one unanswered send, so that saying "it is not there" is about that one. */
const attemptOf = (p: PublicationRow): string => p.sending_at ?? 'first'

/** A job is open once it is live anywhere, and not before. */
async function openJob(jobId: number): Promise<void> {
  await supabaseAdmin()
    .from('job_posts').update({ status: 'open' }).eq('id', jobId).eq('status', 'draft').throwOnError()
}

/**
 * Publish one job to the given channels.
 *
 * The publication row is created BEFORE the send, because its id goes into the
 * Apply link — that is what attributes an applicant to a channel. A failed send
 * keeps its row, so sending again reuses the same link.
 */
export async function publishJob(
  jobId: number,
  channelIds: number[],
  operatorId: string | null,
): Promise<PublishOutcome[]> {
  const db = supabaseAdmin()
  const job = await loadJob(jobId)
  if (!job) return []

  const { data: channels } = await db
    .from('channels')
    .select('id, title, chat_id, kind, active')
    .in('id', channelIds)
    .returns<ChannelRow[]>()
    .throwOnError()

  const outcomes: PublishOutcome[] = []
  for (const channel of channels) outcomes.push(await postTo(job, channel, operatorId, null))

  if (outcomes.some((o) => o.state === 'posted')) await openJob(jobId)
  return outcomes
}

/**
 * One channel. `attempt` is the unanswered send he has looked at and not found:
 * only with it, and only that one, is a post sent again that may be there.
 */
async function postTo(
  job: JobRow,
  channel: ChannelRow,
  operatorId: string | null,
  attempt: string | null,
): Promise<PublishOutcome> {
  const db = supabaseAdmin()
  const method = channel.kind === 'bot_admin' && channel.chat_id ? 'bot' : 'manual'
  const result = (state: PublicationState, detail: string): PublishOutcome => ({
    channelId: channel.id, channelTitle: channel.title, method, state, detail,
    ok: state === 'posted' || state === 'by-hand',
  })

  const { data: row, error: rowError } = await db
    .from('post_publications')
    .upsert(
      { job_post_id: job.id, channel_id: channel.id, method, posted_by: operatorId },
      { onConflict: 'job_post_id,channel_id' },
    )
    .select('id, method, message_id, posted_at, sending_at, error')
    .single<PublicationRow & { id: number }>()
  if (rowError) return result('failed', rowError.message)

  const state = publicationState(row)
  if (state === 'posted') return result(state, 'Already posted.')
  if (state === 'by-hand') return result(state, 'Copy pack ready — post it by hand, then mark it posted.')
  if (state === 'sending') return result(state, 'Being posted right now.')
  if (state === 'unknown' && attempt !== attemptOf(row)) return result(state, UNKNOWN_POST)

  const fail = async (error: string) => {
    await db.from('post_publications').update({ error, sending_at: null })
      .eq('id', row.id).is('posted_at', null).throwOnError()
    return result('failed', error)
  }
  if (!fitsTelegram(job.body)) {
    return fail(`Too long for Telegram (${job.body.length}/4096). Shorten the post.`)
  }
  const username = await botUsername()
  if (!username) {
    // Nothing was sent now. An earlier send that may have arrived still may have.
    if (state === 'unknown') return result(state, `Telegram could not be reached. ${UNKNOWN_POST}`)
    return fail('Telegram could not be reached.')
  }

  // Claimed from exactly the state he saw, so of two taps one sends.
  const claim = db
    .from('post_publications')
    .update({ sending_at: new Date().toISOString(), error: null })
    .eq('id', row.id).is('message_id', null).is('posted_at', null)
  const { data: claimed } = await (row.sending_at ? claim.eq('sending_at', row.sending_at) : claim.is('sending_at', null))
    .select('id').throwOnError()
  if (!claimed.length) return result('sending', 'Another tap is already posting it.')

  const sent = await send(channel.chat_id, job.body, {
    reply_markup: applyButton(applyLink(username, job.id, row.id)),
  })
  if (sent.ok) {
    const { error } = await db
      .from('post_publications')
      .update({ message_id: sent.messageId, posted_at: new Date().toISOString(), sending_at: null, error: null })
      .eq('id', row.id)
    // The claim stays, so nothing sends it again by itself.
    return error
      ? result('unknown', 'Posted, but not recorded. Look at the channel, then mark it as posted.')
      : result('posted', 'Posted.')
  }
  if (sent.arrived === 'no') return fail(sent.reason)

  await db.from('post_publications').update({ error: UNKNOWN_POST })
    .eq('id', row.id).is('posted_at', null).throwOnError()
  return result('unknown', UNKNOWN_POST)
}

async function loadPublication(jobId: number, channelId: number) {
  const { data } = await supabaseAdmin()
    .from('post_publications')
    .select('id, method, message_id, posted_at, sending_at, error, channels(id, title, chat_id, kind, active)')
    .eq('job_post_id', jobId).eq('channel_id', channelId)
    .maybeSingle<PublicationRow & { id: number; channels: ChannelRow }>().throwOnError()
  return data
}

export type RetryResult = { ok: boolean; message: string }

/** Send a post that failed to its one channel again. */
export async function retryPublication(
  jobId: number, channelId: number, operatorId: string, attempt: string | null,
): Promise<RetryResult> {
  const job = await loadJob(jobId)
  if (!job) return { ok: false, message: 'This job is closed.' }
  if (!job.approved_at) return { ok: false, message: 'The post was changed. Approve it first.' }
  const row = await loadPublication(jobId, channelId)
  if (!row) return { ok: false, message: 'This job was never sent to that channel.' }
  if (!row.channels.active) return { ok: false, message: `${row.channels.title} is switched off in Settings.` }

  const outcome = await postTo(job, row.channels, operatorId, attempt)
  if (outcome.state === 'posted') await openJob(jobId)

  const where = outcome.channelTitle
  switch (outcome.state) {
    case 'posted':
      return { ok: true, message: outcome.detail === 'Posted.' ? `Posted to ${where}.` : `It is already in ${where}.` }
    case 'by-hand':
      return { ok: false, message: `You post to ${where} by hand. Copy the text on the job page.` }
    case 'sending':
      return { ok: false, message: `${where}: ${outcome.detail}` }
    case 'unknown':
      return { ok: false, message: `${where}: ${outcome.detail} If it is there, mark it as posted. If not, send it again.` }
    default:
      return { ok: false, message: `Not posted to ${where}: ${outcome.detail}` }
  }
}

/**
 * He looked, and the post is there. The bot never learned its number, so it
 * cannot change this one later: closing the job tells him to.
 */
export async function confirmPublication(jobId: number, channelId: number, operatorId: string): Promise<RetryResult> {
  const row = await loadPublication(jobId, channelId)
  if (!row) return { ok: false, message: 'This job was never sent to that channel.' }
  const state = publicationState(row)
  if (state === 'posted') return { ok: true, message: 'Already marked as posted.' }
  if (state === 'sending') return { ok: false, message: 'It is being posted right now. Wait a minute.' }
  if (state !== 'unknown') return { ok: false, message: 'Telegram did not take this post, so it is not there.' }

  const mark = supabaseAdmin()
    .from('post_publications')
    .update({ posted_at: new Date().toISOString(), posted_by: operatorId, sending_at: null, error: null })
    .eq('id', row.id).is('message_id', null).is('posted_at', null)
  const { data } = await (row.sending_at ? mark.eq('sending_at', row.sending_at) : mark.is('sending_at', null))
    .select('id').throwOnError()
  if (!data.length) return { ok: false, message: 'This changed a moment ago. Look again.' }

  await openJob(jobId)
  return { ok: true, message: `Marked as posted in ${row.channels.title}.` }
}

export type ChannelPost = {
  publicationId: number
  jobId: number
  channelId: number
  channel: string
  method: 'bot' | 'manual'
  state: PublicationState
  /** Why it is not posted, in plain words. Null when there is nothing to explain. */
  reason: string | null
  /** Send this back as `attempt` when he says an `unknown` post is not there. */
  attempt: string | null
  postedAt: string | null
  applyCount: number
}

type PostRow = PublicationRow & {
  id: number; job_post_id: number; channel_id: number; method: 'bot' | 'manual'
  apply_count: number; channels: { title: string }
}
const POST_COLUMNS =
  'id, job_post_id, channel_id, method, message_id, posted_at, sending_at, error, apply_count'

function toChannelPost(p: PostRow): ChannelPost {
  const state = publicationState(p)
  return {
    publicationId: p.id, jobId: p.job_post_id, channelId: p.channel_id, channel: p.channels.title,
    method: p.method, state, reason: publicationReason(p, state),
    attempt: state === 'unknown' ? attemptOf(p) : null,
    postedAt: p.posted_at, applyCount: p.apply_count,
  }
}

/** Every channel one job was sent to, and whether it is there. */
export async function channelPosts(jobId: number): Promise<ChannelPost[]> {
  await requireOperator()
  const { data } = await supabaseAdmin()
    .from('post_publications').select(`${POST_COLUMNS}, channels(title)`)
    .eq('job_post_id', jobId).order('id').returns<PostRow[]>().throwOnError()
  return data.map(toChannelPost)
}

/** Posts that did not arrive, or may not have, on jobs still looking for a tutor. */
export async function failedPosts(): Promise<
  (ChannelPost & { job: { subject: string; grade: string; area: string } })[]
> {
  await requireOperator()
  type Row = PostRow & {
    job_posts: { subject: string; grade: string; area: string; status: string; approved_at: string | null }
  }
  const rows = await allRows<Row>((from, to) =>
    supabaseAdmin().from('post_publications')
      .select(`${POST_COLUMNS}, channels!inner(title, active), job_posts!inner(subject, grade, area, status, approved_at)`)
      .eq('method', 'bot').is('message_id', null).is('posted_at', null)
      .eq('channels.active', true).in('job_posts.status', ['draft', 'open'])
      .order('id').range(from, to))

  return rows
    // Approving comes first, and Today asks for that already.
    .filter((r) => r.job_posts.status === 'open' || r.job_posts.approved_at !== null)
    .map((r) => ({ ...toChannelPost(r), job: r.job_posts }))
    .filter((p) => p.state === 'failed' || p.state === 'unknown')
}

/** The text the operator pastes into a channel the bot cannot post to. Null while the bot's name is not known. */
export async function manualPackFor(publicationId: number): Promise<string | null> {
  await requireOperator()
  const db = supabaseAdmin()

  const { data } = await db
    .from('post_publications')
    .select('id, job_post_id, job_posts(body)')
    .eq('id', publicationId)
    .maybeSingle()
    .throwOnError()

  if (!data) return null

  const job = data.job_posts as unknown as { body: string } | null
  if (!job) return null

  const username = await botUsername()
  if (!username) return null
  const url = applyLink(username, data.job_post_id, data.id)
  return manualPack(job.body, url)
}
