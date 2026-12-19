import type { InlineKeyboard } from 'grammy'
import { copy } from '@/lib/bot/copy'
import { flyerDoneKeyboard } from '@/lib/bot/keyboards'
import { logMessage } from '@/lib/bot/log'
import { formatDateEn } from '@/lib/messaging/dates'
import { formatEtb } from '@/lib/money/commission'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { send, type Sent } from '@/lib/telegram/send'
import { mapUrl } from './maps'
import { rejectReasonLabel, type RejectReason } from './options'

/**
 * Everything that reaches a flyer worker. Only ever called from an operator's
 * tap: nothing here may be put on a schedule.
 */

async function tell(telegramId: number, text: string, keyboard?: InlineKeyboard): Promise<Sent> {
  const result = await send(telegramId, text, {
    link_preview_options: { is_disabled: true },
    ...(keyboard ? { reply_markup: keyboard } : {}),
  })
  if (result.ok) {
    await logMessage({
      direction: 'out', telegramId, chatId: telegramId, kind: 'flyer', payload: { text },
    })
  }
  return result
}

/** `reason` is why the worker could not be reached. The schools stay to be sent. */
export type SendResult = {
  sent: number; failed: number; workerName?: string; reason?: string; error?: string
}

/**
 * Send a worker their planned schools, one message each.
 *
 * Each school is claimed (planned → sent) before its message goes, and given
 * back if the message fails. Claiming first is what makes a double tap safe:
 * the second run finds nothing left to claim, instead of sending it all twice.
 */
export async function sendPlannedWork(campaignId: number, workerId: number): Promise<SendResult> {
  const none = { sent: 0, failed: 0 }
  const db = supabaseAdmin()

  const [{ data: worker }, { data: campaign }, { data: planned, error }] = await Promise.all([
    db.from('flyer_workers').select('full_name, telegram_id, active').eq('id', workerId).maybeSingle(),
    db.from('campaigns').select('status').eq('id', campaignId).maybeSingle(),
    db
      .from('flyer_assignments')
      .select('id, flyers_planned, planned_on, pay_cents, schools(name, area, sub_city, lat, lng)')
      .eq('campaign_id', campaignId)
      .eq('worker_id', workerId)
      .eq('status', 'planned')
      .order('planned_on').order('id'),
  ])
  if (error) return { ...none, error: error.message }
  if (!worker || !campaign) return { ...none, error: 'That worker or campaign was not found.' }
  if (campaign.status !== 'active') return { ...none, error: 'This campaign is finished.' }
  if (!worker.active) return { ...none, error: `${worker.full_name} is not active.` }
  if (worker.telegram_id === null) {
    return { ...none, error: `${worker.full_name} has not opened the bot link yet. Share it first.` }
  }
  if (!planned?.length) return { ...none, error: 'Nothing left to send.' }

  let sent = 0
  let failed = 0

  for (const a of planned) {
    const { data: claimed, error: claimError } = await db
      .from('flyer_assignments')
      .update({ status: 'sent', sent_at: new Date().toISOString() })
      .eq('id', a.id)
      .eq('status', 'planned')
      .select('id')
    if (claimError) {
      failed += 1
      continue
    }
    // Somebody else's tap has it, or it was cancelled a moment ago.
    if (!claimed?.length) continue

    const school = a.schools as unknown as {
      name: string; area: string | null; sub_city: string | null; lat: number | null; lng: number | null
    }
    const result = await tell(
      Number(worker.telegram_id),
      copy.flyer.work({
        school: school.name,
        area: [school.area, school.sub_city].filter(Boolean).join(', ') || 'See the map',
        mapUrl: mapUrl(school),
        flyers: a.flyers_planned,
        date: formatDateEn(new Date(`${a.planned_on}T00:00:00Z`)),
        pay: formatEtb(Number(a.pay_cents)),
      }),
      flyerDoneKeyboard(a.id),
    )
    if (result.ok) {
      sent += 1
      continue
    }

    const { error: releaseError } = await db
      .from('flyer_assignments')
      .update({ status: 'planned', sent_at: null })
      .eq('id', a.id)
      .eq('status', 'sent')
    if (releaseError) console.error(`assignment ${a.id} is marked sent but was not`, releaseError.message)
    // The next one would fail the same way, and each can take ten seconds.
    return { sent, failed: planned.length - sent, workerName: worker.full_name, reason: result.reason }
  }

  return { sent, failed, workerName: worker.full_name }
}

export type ReviewResult =
  | { ok: true; told: boolean; workerName: string }
  | { ok: false; error: string }

/** Approve or send back one photo. Only the first answer counts, and only it is sent. */
export async function reviewPhoto(
  assignmentId: number,
  verdict: 'approve' | 'reject',
  reason: RejectReason | null,
): Promise<ReviewResult> {
  const { data, error } = await supabaseAdmin()
    .from('flyer_assignments')
    .update({
      status: verdict === 'approve' ? 'approved' : 'rejected',
      reject_reason: verdict === 'approve' ? null : reason,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', assignmentId)
    .eq('status', 'submitted')
    .select('id, pay_cents, schools(name), flyer_workers(full_name, telegram_id)')
    .maybeSingle()

  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: false, error: 'There is no photo waiting here. It was already reviewed.' }

  const school = (data.schools as unknown as { name: string }).name
  const worker = data.flyer_workers as unknown as { full_name: string; telegram_id: number | null }

  const told =
    worker.telegram_id !== null &&
    (await tell(
      Number(worker.telegram_id),
      verdict === 'approve'
        ? copy.flyer.approved(school, formatEtb(Number(data.pay_cents)))
        : copy.flyer.rejected(school, rejectReasonLabel(reason) ?? ''),
      verdict === 'approve' ? undefined : flyerDoneKeyboard(data.id),
    )).ok

  return { ok: true, told, workerName: worker.full_name }
}
