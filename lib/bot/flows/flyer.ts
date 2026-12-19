import { randomUUID } from 'node:crypto'
import type { Context } from 'grammy'
import { env } from '@/lib/env'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { MAX_UPLOAD_BYTES } from '@/lib/candidates/files'
import { backKeyboard } from '@/lib/bot/keyboards'
import { copy } from '@/lib/bot/copy'
import { logMessage } from '@/lib/bot/log'
import { getSession, saveSession, type Session } from '@/lib/bot/session'
import type { AssignmentStatus } from '@/lib/marketing/types'

/**
 * A flyer worker proving a school was done: tap Done, send one photo.
 *
 * The same person may also be a tutor, halfway through registering. So the
 * flow remembers what it interrupted and gives it back, and it only ever looks
 * at a message while somebody is actually inside it.
 */

export const FLYER_FLOW = 'flyer'

type FlyerState = {
  assignmentId?: number
  resume?: { flow: string | null; step: string | null }
  /** The album the last photo came from. Its other photos arrive after the flow has ended. */
  album?: string | null
}

/**
 * Statuses a photo may still be sent for. `planned` is here because a send that
 * timed out may have arrived: the worker holding the message has done the work.
 */
const OPEN: AssignmentStatus[] = ['planned', 'sent', 'rejected']

const IMAGE = /^image\/(jpeg|png|webp)$/

function stateOf(session: Session | null): FlyerState {
  return (session?.data.flyer as FlyerState | null | undefined) ?? {}
}

async function say(ctx: Context, text: string, withBack = false): Promise<void> {
  await ctx.reply(text, withBack ? { reply_markup: backKeyboard() } : undefined)
  await logMessage({
    direction: 'out', telegramId: ctx.from?.id, chatId: ctx.chat?.id, kind: 'flyer', payload: { text },
  })
}

/** The worker opening the link the operator shared. First account to open it keeps it. */
export async function connectFlyerWorker(ctx: Context, token: string): Promise<void> {
  const db = supabaseAdmin()
  const telegramId = ctx.from!.id

  const { data: worker, error } = await db
    .from('flyer_workers')
    .select('id, full_name, telegram_id, active')
    .eq('invite_token', token)
    .maybeSingle()
  if (error) throw error

  if (!worker || !worker.active) {
    await say(ctx, copy.flyer.linkRefused)
    return
  }
  if (worker.telegram_id !== null) {
    await say(ctx, Number(worker.telegram_id) === telegramId ? copy.flyer.alreadyLinked : copy.flyer.linkRefused)
    return
  }

  // Only while it is still free: two people opening it together must not both win.
  const { data: linked, error: linkError } = await db
    .from('flyer_workers')
    .update({ telegram_id: telegramId })
    .eq('id', worker.id)
    .is('telegram_id', null)
    .select('id')

  if (linkError || !linked?.length) {
    // Taken a moment ago, or this account is already a different worker.
    await say(ctx, copy.flyer.linkRefused)
    return
  }
  await say(ctx, copy.flyer.linked(worker.full_name))
}

type Owned = { id: number; worker_id: number; status: AssignmentStatus; school: string }

/** The assignment, only if it belongs to the person asking. */
async function ownAssignment(telegramId: number, assignmentId: number): Promise<Owned | null> {
  const { data, error } = await supabaseAdmin()
    .from('flyer_assignments')
    .select('id, worker_id, status, schools(name), flyer_workers!inner(telegram_id)')
    .eq('id', assignmentId)
    .eq('flyer_workers.telegram_id', telegramId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    id: data.id,
    worker_id: data.worker_id,
    status: data.status,
    school: (data.schools as unknown as { name: string }).name,
  }
}

/** Why a photo is not wanted for it, or null when one is. */
function closedBecause(a: Owned | null): string | null {
  if (!a || a.status === 'cancelled') return copy.flyer.notYours
  if (a.status === 'submitted') return copy.flyer.alreadyReceived
  if (a.status === 'approved') return copy.flyer.alreadyApproved
  return null
}

export async function handleFlyerCallback(ctx: Context, assignmentId: number): Promise<void> {
  await ctx.answerCallbackQuery()

  const assignment = await ownAssignment(ctx.from!.id, assignmentId)
  const closed = closedBecause(assignment)
  if (closed || !assignment) {
    await say(ctx, closed ?? copy.flyer.notYours)
    return
  }

  const session = await getSession(ctx.from!.id)
  const resume =
    session?.flow === FLYER_FLOW
      ? stateOf(session).resume
      : { flow: session?.flow ?? null, step: session?.step ?? null }

  await saveSession(ctx.from!.id, ctx.chat!.id, {
    flow: FLYER_FLOW,
    step: 'photo',
    data: { flyer: { assignmentId, resume } satisfies FlyerState },
  })
  await say(ctx, copy.flyer.askPhoto(assignment.school), true)
}

/** End the flow and put back whatever it interrupted. Does nothing outside it. */
export async function leaveFlyerFlow(
  ctx: Context,
  session: Session | null,
  album: string | null = null,
): Promise<void> {
  if (session?.flow !== FLYER_FLOW) return
  const { resume } = stateOf(session)
  await saveSession(ctx.from!.id, ctx.chat!.id, {
    flow: resume?.flow ?? null,
    step: resume?.step ?? null,
    data: { flyer: { album } satisfies FlyerState },
  })
}

export async function handleFlyerMessage(ctx: Context): Promise<boolean> {
  const msg = ctx.message
  if (!msg) return false

  const session = await getSession(ctx.from!.id)
  const state = stateOf(session)
  const album = msg.media_group_id ?? null

  if (session?.flow !== FLYER_FLOW) {
    // The rest of an album whose first photo was taken. Without this a worker
    // who is also a tutor would have them filed as a CV.
    return album !== null && state.album === album
  }

  const photo = msg.photo?.[msg.photo.length - 1]
  // A photo sent "as a file" is still a photo.
  const doc = msg.document && IMAGE.test(msg.document.mime_type ?? '') ? msg.document : undefined
  const file = photo ?? doc
  if (!file) {
    // Words are for the rest of the bot. A worker may also be a tutor, and "I
    // quit" must reach the operator. They are still asked for the photo.
    if (msg.text) return false
    await say(ctx, copy.flyer.photoOnly, true)
    return true
  }

  // Checked again: it may have been cancelled, or sent already, since the tap.
  const assignment = await ownAssignment(ctx.from!.id, Number(state.assignmentId ?? 0))
  const closed = closedBecause(assignment)
  if (closed || !assignment) {
    await leaveFlyerFlow(ctx, session, album)
    // The other photos of an album already counted. One answer is enough.
    if (!(album && assignment?.status === 'submitted')) await say(ctx, closed ?? copy.flyer.notYours)
    return true
  }

  if ((file.file_size ?? 0) > MAX_UPLOAD_BYTES) {
    await say(ctx, copy.flyer.tooBig, true)
    return true
  }

  const mime = doc?.mime_type ?? 'image/jpeg'
  const outcome = await submitPhoto(ctx, assignment, file.file_id, mime)
  if (outcome === 'failed') {
    // Still in the flow, so sending it again is all they have to do.
    await say(ctx, copy.flyer.failed, true)
    return true
  }

  await leaveFlyerFlow(ctx, session, album)
  if (outcome === 'saved') await say(ctx, copy.flyer.received(assignment.school))
  else if (!album) await say(ctx, copy.flyer.alreadyReceived)
  return true
}

async function submitPhoto(
  ctx: Context,
  assignment: Owned,
  fileId: string,
  mime: string,
): Promise<'saved' | 'taken' | 'failed'> {
  const bucket = supabaseAdmin().storage.from('cvs')
  const path = `flyers/${assignment.id}/${randomUUID()}.${mime.split('/')[1]}`

  try {
    const file = await ctx.api.getFile(fileId)
    const res = await fetch(`https://api.telegram.org/file/bot${env.telegramBotToken}/${file.file_path}`)
    if (!res.ok) throw new Error(`telegram file download: ${res.status}`)

    const { error: uploadError } = await bucket.upload(path, await res.arrayBuffer(), { contentType: mime })
    if (uploadError) throw uploadError

    // The status is part of the condition, so of two photos only one counts.
    const { data, error } = await supabaseAdmin()
      .from('flyer_assignments')
      .update({
        status: 'submitted',
        submitted_at: new Date().toISOString(),
        photo_path: path,
        reject_reason: null,
        reviewed_at: null,
      })
      .eq('id', assignment.id)
      .eq('worker_id', assignment.worker_id)
      .in('status', OPEN)
      .select('id')

    if (error || !data?.length) {
      await bucket.remove([path])
      if (error) throw error
      return 'taken'
    }
    return 'saved'
  } catch (err) {
    console.error('flyer photo failed', err instanceof Error ? err.message : err)
    return 'failed'
  }
}
