import { supabaseAdmin } from '@/lib/supabase/admin'
import { isPayable, type PayoutProvider } from '@/lib/candidates/payout-details'
import { send, type Sent } from '@/lib/telegram/send'
import { logMessage } from '@/lib/bot/log'
import { payoutFor } from '@/lib/money/payout'
import { formatEtb } from '@/lib/money/commission'
import { introductionAm } from '@/lib/messaging/parent'

async function tell(chatId: number | null, text: string): Promise<Sent> {
  const sent = await send(chatId, text)
  if (sent.ok) await logMessage({ direction: 'out', chatId, kind: 'payout', payload: { text } })
  return sent
}

/**
 * A paid invoice produces a payout. Called wherever an invoice becomes paid —
 * an auto-matched SMS, or the operator marking it by hand.
 *
 * Idempotent: invoice_id is unique on payouts, so a second call adds nothing.
 */
export async function createPayoutForInvoice(invoiceId: number): Promise<ContactRelease> {
  const db = supabaseAdmin()

  const { data: inv } = await db
    .from('invoices')
    .select('id, placement_id, gross_cents, commission_cents, net_cents, status, placements(candidate_id)')
    .eq('id', invoiceId)
    .maybeSingle()
    .throwOnError()

  if (!inv || inv.status !== 'paid') return { released: false }

  const candidateId = (inv.placements as unknown as { candidate_id: number } | null)?.candidate_id
  if (!candidateId) return { released: false }

  // Throws rather than paying a figure that does not add up.
  const payout = payoutFor({
    invoiceId: inv.id,
    grossCents: Number(inv.gross_cents),
    commissionCents: Number(inv.commission_cents),
    netCents: Number(inv.net_cents),
  })

  const { error } = await db
    .from('payouts')
    .upsert(
      {
        invoice_id: payout.invoiceId,
        placement_id: inv.placement_id,
        candidate_id: candidateId,
        gross_cents: payout.grossCents,
        commission_cents: payout.commissionCents,
        net_cents: payout.netCents,
      },
      { onConflict: 'invoice_id', ignoreDuplicates: true },
    )

  // The tutor's money. Said out loud, so it is tried again.
  if (error) throw new Error(`The tutor's payout was not created: ${error.message}`)

  return releaseContactsIfDue(inv.placement_id)
}

/** Not released: the rule says otherwise, or it happened before. */
export type ContactRelease =
  | { released: false }
  | {
      released: true
      tutorName: string
      /** The family's number, to the tutor. Null when we have no number to give. */
      told: Sent | null
      /** The tutor's number, to the family. */
      family: 'telegram' | 'queue' | 'nowhere'
    }

/**
 * `contact_release: after_first_payment` — the default, and the whole point of
 * it. The month of highest exposure has now been paid, so both sides get the
 * other's number.
 */
export async function releaseContactsIfDue(placementId: number): Promise<ContactRelease> {
  const db = supabaseAdmin()

  const { data: setting } = await db
    .from('settings').select('value').eq('key', 'contact_release').maybeSingle()
    .throwOnError()
  const rule = (setting?.value as { rule?: string } | null)?.rule ?? 'after_first_payment'
  if (rule !== 'after_first_payment') return { released: false }

  const { data: p } = await db
    .from('placements')
    .select('id, contacts_released_at, first_paid_at, candidates(chat_id, full_name, phone), clients(id, full_name, phone), job_posts(subject, grade, area, days_per_week)')
    .eq('id', placementId)
    .maybeSingle()
    .throwOnError()
  if (!p || p.contacts_released_at) return { released: false }

  const tutor = p.candidates as unknown as { chat_id: number | null; full_name: string | null; phone: string | null } | null
  const client = p.clients as unknown as { id: number; full_name: string; phone: string | null } | null
  const job = p.job_posts as unknown as { subject: string; grade: string; area: string; days_per_week: number } | null

  const now = new Date().toISOString()
  const { data: released } = await db
    .from('placements')
    .update({ first_paid_at: p.first_paid_at ?? now, contacts_released_at: now })
    .eq('id', placementId)
    .is('contacts_released_at', null)
    .select('id')
    .throwOnError()
  if (!released.length) return { released: false }

  // The tutor gets the parent's number over Telegram, where length is free.
  let told: Sent | null = null
  if (client?.phone) {
    told = await tell(
      tutor?.chat_id ?? null,
      [
        'The first month has been paid, so here are the family\'s details.',
        '',
        `${client.full_name} — ${client.phone}`,
        '',
        'You can arrange lessons with them directly from now on.',
      ].join('\n'),
    )
  }

  // The parent gets the tutor's number by SMS, in Amharic, for the operator to send.
  let family: 'telegram' | 'queue' | 'nowhere' = 'nowhere'
  if (job && tutor && client) {
    const { notifyClient } = await import('@/lib/messaging/notify')
    // The release is recorded and is not repeated, so a failure is reported, not thrown.
    const sent = await notifyClient(
      client.id,
      introductionAm(
        tutor.full_name ?? 'አስተማሪዎ',
        tutor.phone,
        { subject: job.subject, grade: job.grade, area: job.area, daysPerWeek: job.days_per_week },
        true,
      ),
      'introduction',
    ).catch(() => ({ via: 'nowhere' as const }))
    family = sent.via
  }

  return { released: true, tutorName: tutor?.full_name ?? 'The tutor', told, family }
}

export type PaidResult =
  | { outcome: 'paid'; name: string; told: Sent }
  | { outcome: 'already' }
  | { outcome: 'not-found' }
  | { outcome: 'no-account'; name: string }

/**
 * The operator has actually sent the money. Refused while the tutor has no
 * account saved: there was nowhere to send it, so it cannot have been sent.
 */
export async function markPayoutPaid(payoutId: number, txnRef: string | null): Promise<PaidResult> {
  const db = supabaseAdmin()

  const { data: payout } = await db
    .from('payouts')
    .select('id, net_cents, status, candidates(full_name, chat_id, payout_provider, payout_account, payout_name, payout_bank)')
    .eq('id', payoutId)
    .maybeSingle()
    .throwOnError()
  if (!payout || payout.status === 'cancelled') return { outcome: 'not-found' }
  if (payout.status === 'paid') return { outcome: 'already' }

  const tutor = payout.candidates as unknown as {
    full_name: string | null; chat_id: number | null; payout_provider: PayoutProvider | null
    payout_account: string | null; payout_name: string | null; payout_bank: string | null
  }
  const name = tutor.full_name ?? 'The tutor'
  const payable = isPayable({
    provider: tutor.payout_provider, account: tutor.payout_account,
    name: tutor.payout_name, bank: tutor.payout_bank,
  })
  if (!payable) return { outcome: 'no-account', name }

  // Claimed, so a double tap tells the tutor once.
  const { data: paid } = await db
    .from('payouts')
    .update({ status: 'paid', paid_at: new Date().toISOString(), txn_ref: txnRef })
    .eq('id', payoutId)
    .eq('status', 'due')
    .select('id')
    .throwOnError()
  if (!paid.length) return { outcome: 'already' }

  const told = await tell(
    tutor.chat_id,
    [
      `${formatEtb(Number(payout.net_cents))} ETB has been sent to you.`,
      txnRef ? `Reference: ${txnRef}` : '',
      '',
      'Nothing to reply to.',
    ].filter(Boolean).join('\n'),
  )
  return { outcome: 'paid', name, told }
}
