import { requireOperator } from '@/lib/auth/operator'
import { supabaseAdmin } from '@/lib/supabase/admin'
import {
  billingDecision, buildMonthlyInvoice, dueDate, parsePeriod, type BillablePlacement, type MonthlyInvoice,
} from '@/lib/money/invoice'
import { generateReference } from '@/lib/money/reference'
import { formatEtb } from '@/lib/money/commission'
import { invoiceAm, overdueAm } from '@/lib/messaging/parent'
import { formatDateAm } from '@/lib/messaging/dates'
import { addisToday } from '@/lib/plan/week'
import type { Schedule } from '@/lib/placements/schedule'
import { allRows } from '@/lib/supabase/rows'
import type { ContactRelease } from '@/lib/payouts/service'

async function billingSettings(): Promise<{ dueInDays: number }> {
  const { data } = await supabaseAdmin()
    .from('settings').select('value').eq('key', 'billing').maybeSingle()
    .throwOnError()
  const v = (data?.value ?? {}) as { due_in_days?: number }
  return { dueInDays: v.due_in_days ?? 7 }
}

/** Unique across the whole table, so a few collisions are simply retried. */
async function freshReference(): Promise<string | null> {
  const db = supabaseAdmin()
  for (let attempt = 0; attempt < 12; attempt++) {
    const code = generateReference()
    const { data } = await db.from('invoices').select('id').eq('reference', code).maybeSingle().throwOnError()
    if (!data) return code
  }
  return null
}

export type SkippedInvoice = {
  placementId: number
  jobId: number
  /** "Maths · Grade 9 · Bole" */
  job: string
  code: 'no-parent' | 'already-made' | 'dates' | 'nothing-to-bill' | 'failed'
  reason: string
}

export type FlaggedInvoice = { placementId: number; jobId: number; job: string; reason: string }

export type GenerateResult = {
  created: number
  skipped: SkippedInvoice[]
  /** Lessons did not run the whole month, so they were counted. Look before sending. */
  flagged: FlaggedInvoice[]
  error?: string
}

type PlacementToBill = {
  id: number; job_post_id: number; client_id: number | null; rate_amount: number
  rate_period: BillablePlacement['ratePeriod']; commission_percent: number; schedule: Schedule | null
  status: string; starts_on: string | null; ends_on: string | null; created_at: string
  job_posts: { subject: string; grade: string; area: string } | null
}

/** Why to look, and what was charged: "lessons started on 2026-12-14. 8 of 13 lessons charged". */
function whyCheck(check: string, invoice: MonthlyInvoice, wasCounted: boolean): string {
  return `${check}. ${wasCounted ? `${invoice.description} charged` : 'The full month is charged'}`
}

type ToBill = FlaggedInvoice & { check: string | null; commissionPercent: number; invoice: MonthlyInvoice }

export type MonthPlan = { period: string; toBill: ToBill[]; skipped: SkippedInvoice[] }

/**
 * What billing these months would do, without doing it. The Today card and the
 * button both use this, so the card can never promise an invoice the button
 * will not make.
 */
export async function planMonths(periods: string[]): Promise<MonthPlan[]> {
  await requireOperator()
  const db = supabaseAdmin()
  const [placements, made] = await Promise.all([
    allRows<PlacementToBill>((from, to) =>
      db
        .from('placements')
        .select('id, job_post_id, client_id, rate_amount, rate_period, commission_percent, schedule, status, starts_on, ends_on, created_at, job_posts(subject, grade, area)')
        // Ended ones too: the month somebody left is still owed.
        .in('status', ['active', 'ended'])
        .order('id').range(from, to)),
    allRows<{ placement_id: number; period: string }>((from, to) =>
      db.from('invoices').select('placement_id, period').in('period', periods).order('id').range(from, to)),
  ])
  const done = new Set(made.map((i) => `${i.placement_id}:${i.period}`))

  return periods.map((period) => {
    const { year, month } = parsePeriod(period)!
    const plan: MonthPlan = { period, toBill: [], skipped: [] }

    for (const p of placements) {
      const job = p.job_posts ? `${p.job_posts.subject} · ${p.job_posts.grade} · ${p.job_posts.area}` : 'A placement'
      const where = { placementId: p.id, jobId: p.job_post_id, job }

      const decision = billingDecision(
        {
          status: p.status, startsOn: p.starts_on, endsOn: p.ends_on,
          hiredOn: addisToday(new Date(p.created_at)),
        },
        period,
      )
      if (!decision.bill) {
        // Somebody who left months ago is not news every month.
        if (p.status === 'active') plan.skipped.push({ ...where, code: 'dates', reason: decision.reason })
        continue
      }
      if (done.has(`${p.id}:${period}`)) {
        plan.skipped.push({ ...where, code: 'already-made', reason: 'already invoiced for this month' })
        continue
      }
      if (!p.client_id) {
        plan.skipped.push({ ...where, code: 'no-parent', reason: 'no parent on the placement' })
        continue
      }

      const commissionPercent = Number(p.commission_percent)
      const invoice = buildMonthlyInvoice(
        { rateAmountEtb: Number(p.rate_amount), ratePeriod: p.rate_period, commissionPercent, schedule: p.schedule },
        year, month, decision.part,
      )
      if (invoice.grossCents <= 0) {
        plan.skipped.push({
          ...where, code: 'nothing-to-bill',
          reason: p.schedule ? `no lessons fell in ${decision.part ? 'those days' : 'this month'}` : 'no schedule, so the lessons cannot be counted',
        })
        continue
      }
      const check = decision.check && whyCheck(decision.check, invoice, !!decision.part && !!p.schedule)
      plan.toBill.push({ ...where, reason: check ?? '', check, commissionPercent, invoice })
    }
    return plan
  })
}

/**
 * One invoice per placement that had lessons in the given month.
 *
 * Re-running is safe: (placement, period) is unique, so a second run over the
 * same month adds nothing and changes nothing. That matters because the
 * operator will click this more than once.
 */
export async function generateMonth(period: string): Promise<GenerateResult> {
  if (!parsePeriod(period)) return { created: 0, skipped: [], flagged: [], error: 'That is not a month.' }

  let plan: MonthPlan
  try {
    ;[plan] = await planMonths([period])
  } catch (err) {
    return { created: 0, skipped: [], flagged: [], error: err instanceof Error ? err.message : String(err) }
  }

  const { dueInDays } = await billingSettings()
  const { skipped } = plan
  const flagged: FlaggedInvoice[] = []
  let created = 0

  for (const { invoice, check, commissionPercent, ...item } of plan.toBill) {
    const where = { placementId: item.placementId, jobId: item.jobId, job: item.job }
    const reference = await freshReference().catch(() => null)
    if (!reference) {
      skipped.push({ ...where, code: 'failed', reason: 'could not allocate a reference' })
      continue
    }

    const issuedOn = new Date()
    const { data: id, error } = await supabaseAdmin().rpc('create_invoice', {
      p_invoice: {
        placement_id: where.placementId,
        period,
        gross_cents: invoice.split.grossCents,
        commission_cents: invoice.split.commissionCents,
        net_cents: invoice.split.netCents,
        commission_percent: commissionPercent,
        description: invoice.description,
        reference,
        issued_on: issuedOn.toISOString().slice(0, 10),
        due_on: dueDate(issuedOn, dueInDays).toISOString().slice(0, 10),
        part_month: check !== null,
      },
    })

    if (error?.message.includes('invoices_placement_id_period_key')) {
      skipped.push({ ...where, code: 'already-made', reason: 'already invoiced for this month' })
    } else if (error) {
      skipped.push({ ...where, code: 'failed', reason: error.message })
    } else if (id === null) {
      skipped.push({ ...where, code: 'dates', reason: 'the placement ended while this was running' })
    } else {
      created++
      if (check) flagged.push({ ...where, reason: check })
    }
  }

  return { created, skipped, flagged }
}

type DraftPrice = { grossCents: number; changed: boolean; cancelled: boolean; left: string | null }

/**
 * Work a draft out again from the dates and schedule as they are now.
 *
 * A start date, a last day or a schedule can all change after a draft is made,
 * and the family must be charged for the lessons as they stand. Only a draft is
 * ever touched: once a family has the bill, its amount does not move.
 */
async function priceDraftAgain(invoiceId: number): Promise<DraftPrice | null> {
  const db = supabaseAdmin()
  const { data: inv } = await db
    .from('invoices')
    .select('period, gross_cents, commission_percent, part_month, description, placements(rate_amount, rate_period, schedule, status, starts_on, ends_on, created_at)')
    .eq('id', invoiceId).eq('status', 'draft')
    .maybeSingle().throwOnError()
  const month = inv && parsePeriod(inv.period)
  if (!inv || !month) return null

  const p = inv.placements as unknown as PlacementToBill
  const was = Number(inv.gross_cents)
  const decision = billingDecision(
    { status: p.status, startsOn: p.starts_on, endsOn: p.ends_on, hiredOn: addisToday(new Date(p.created_at)) },
    inv.period,
  )
  if (!decision.bill) return { grossCents: was, changed: false, cancelled: false, left: decision.reason }

  const commissionPercent = Number(inv.commission_percent)
  const invoice = buildMonthlyInvoice(
    { rateAmountEtb: Number(p.rate_amount), ratePeriod: p.rate_period, commissionPercent, schedule: p.schedule },
    month.year, month.month, decision.part,
  )

  if (invoice.grossCents <= 0) {
    // The tutor left before the first lesson of the month: nothing is owed.
    const cancel = p.status === 'ended' && !!p.schedule
    if (cancel) {
      await db.from('invoices').update({ status: 'cancelled' })
        .eq('id', invoiceId).eq('status', 'draft').throwOnError()
    }
    return { grossCents: was, changed: false, cancelled: cancel, left: 'no lessons can be counted for that month' }
  }

  const changed = invoice.grossCents !== was
  const partMonth = decision.check !== null
  if (changed || partMonth !== inv.part_month || invoice.description !== inv.description) {
    await db.from('invoices')
      .update({
        gross_cents: invoice.split.grossCents,
        commission_cents: invoice.split.commissionCents,
        net_cents: invoice.split.netCents,
        description: invoice.description,
        part_month: partMonth,
      })
      .eq('id', invoiceId).eq('status', 'draft').throwOnError()
  }
  return {
    grossCents: invoice.grossCents, changed, cancelled: false,
    left: decision.check && whyCheck(decision.check, invoice, !!decision.part && !!p.schedule),
  }
}

/** After a placement's dates or days change. What happened to its drafts. */
export async function priceDraftsAgain(placementId: number): Promise<{ changed: number; cancelled: number }> {
  const { data } = await supabaseAdmin()
    .from('invoices').select('id').eq('placement_id', placementId).eq('status', 'draft').throwOnError()
  const result = { changed: 0, cancelled: 0 }
  for (const { id } of data) {
    const price = await priceDraftAgain(id)
    if (price?.changed) result.changed++
    if (price?.cancelled) result.cancelled++
  }
  return result
}

export type QueueResult =
  | { ok: true; via: 'telegram' | 'queue' }
  /** `waiting`: it is in To send. Otherwise another tap sent it, or is sending it. */
  | { ok: true; via: 'already'; waiting: boolean }
  | { ok: false; reason: string }

/** How soon a second identical request is taken for a double tap. */
const RESEND_AFTER_MS = 60_000
const CHASE_AFTER_MS = 3_600_000

/**
 * Put an invoice's Amharic message in the queue for the operator to send, or
 * send it, if the parent has connected Telegram.
 *
 * The invoice is claimed first and given back if nothing went out. A family
 * that is billed twice in a minute pays twice, or stops trusting the bills.
 */
export async function queueInvoiceMessage(invoiceId: number, chase = false): Promise<QueueResult> {
  const db = supabaseAdmin()

  const { data: inv } = await db
    .from('invoices')
    .select('id, client_id, gross_cents, reference, due_on, status, sent_at, chased_at')
    .eq('id', invoiceId)
    .maybeSingle()
    .throwOnError()
  if (!inv) return { ok: false, reason: 'That invoice was not found.' }
  if (inv.status === 'paid') return { ok: false, reason: 'It is already paid.' }
  if (inv.status === 'cancelled') return { ok: false, reason: 'It was cancelled.' }

  // Never send an amount he has not seen.
  const price = inv.status === 'draft' ? await priceDraftAgain(inv.id) : null
  if (price?.cancelled) return { ok: false, reason: 'No lessons fell in that month, so it was cancelled.' }
  if (price?.changed) {
    return { ok: false, reason: `The dates changed, so it is now ${formatEtb(price.grossCents)} ETB. Check it, then tap again.` }
  }

  const purpose = chase ? 'overdue' : 'invoice'
  const { data: waiting } = await db
    .from('outbox').select('id')
    .eq('invoice_id', inv.id).eq('purpose', purpose).eq('status', 'pending').limit(1)
    .throwOnError()
  if (waiting?.length) return { ok: true, via: 'already', waiting: true }

  const now = new Date()
  const before = (ms: number) => new Date(now.getTime() - ms).toISOString()
  const claim = chase
    ? db.from('invoices').update({ chased_at: now.toISOString() }).eq('id', inv.id)
        .in('status', ['draft', 'sent'])
        .or(`chased_at.is.null,chased_at.lt.${before(CHASE_AFTER_MS)}`)
    : db.from('invoices').update({ status: 'sent', sent_at: now.toISOString() }).eq('id', inv.id)
        .or(`status.eq.draft,and(status.eq.sent,sent_at.is.null),and(status.eq.sent,sent_at.lt.${before(RESEND_AFTER_MS)})`)
  // The amount too: it may have been worked out again since it was read.
  const { data: claimed, error } = await claim.eq('gross_cents', inv.gross_cents).select('id')
  if (error) return { ok: false, reason: error.message }
  if (!claimed?.length) return { ok: true, via: 'already', waiting: false }

  const giveBack = () =>
    chase
      ? db.from('invoices').update({ chased_at: inv.chased_at }).eq('id', inv.id)
          .eq('chased_at', now.toISOString())
      : db.from('invoices').update({ status: inv.status, sent_at: inv.sent_at }).eq('id', inv.id)
          .eq('status', 'sent').eq('sent_at', now.toISOString())

  try {
    const amount = formatEtb(Number(inv.gross_cents))

    // Where to send it. A bill that does not say this is not a bill.
    const { paymentDetails, payIntoSms } = await import('@/lib/settings/payment-details')
    const payInto = payIntoSms(await paymentDetails())

    const body = chase
      ? overdueAm(amount, inv.reference, payInto)
      : invoiceAm(amount, inv.reference, formatDateAm(new Date(`${inv.due_on}T00:00:00Z`)), payInto)

    // Telegram if the parent has connected, the send queue if not.
    const { notifyClient } = await import('@/lib/messaging/notify')
    const sent = await notifyClient(inv.client_id, body, purpose, inv.id)
    if (sent.via !== 'nowhere') return { ok: true, via: sent.via }
  } catch (err) {
    console.error('could not queue an invoice', err instanceof Error ? err.message : err)
  }
  await giveBack()
  return { ok: false, reason: 'It could not be queued. Try again.' }
}

export type QueueAllResult = {
  queued: number
  telegram: number
  /** Not sent, and why. Part months are always left for him to read first. */
  left: { invoiceId: number; reference: string; reason: string }[]
}

/**
 * Every draft invoice at once. Sequential: it is one tap, and Telegram has limits.
 *
 * Each is worked out again here rather than trusted from when the draft was
 * made. A start or last day written since then may have made it a part month.
 */
export async function queueAllDrafts(period: string | null): Promise<QueueAllResult> {
  const drafts = await allRows<{ id: number; reference: string }>((from, to) => {
    const q = supabaseAdmin().from('invoices').select('id, reference').eq('status', 'draft')
    return (period ? q.eq('period', period) : q).order('id').range(from, to)
  })

  const result: QueueAllResult = { queued: 0, telegram: 0, left: [] }
  for (const d of drafts) {
    const leave = (reason: string) =>
      result.left.push({ invoiceId: d.id, reference: d.reference, reason })

    const price = await priceDraftAgain(d.id).catch((err: unknown) => {
      console.error('could not work out an invoice', err instanceof Error ? err.message : err)
      return 'failed' as const
    })
    if (price === 'failed') {
      leave('The amount could not be checked. Try again.')
      continue
    }
    if (price?.left) {
      leave(price.left)
      continue
    }
    if (price?.changed) {
      leave(`the amount changed to ${formatEtb(price.grossCents)} ETB`)
      continue
    }

    const r = await queueInvoiceMessage(d.id).catch((err): QueueResult => {
      console.error('could not queue an invoice', err instanceof Error ? err.message : err)
      return { ok: false, reason: 'It could not be queued. Try again.' }
    })
    if (!r.ok) leave(r.reason)
    else if (r.via === 'queue') result.queued += 1
    else if (r.via === 'telegram') result.telegram += 1
  }
  return result
}

/** Safe to repeat. True when this call is the one that marked it. */
export async function markInvoicePaid(invoiceId: number, by: 'operator' | 'sms'): Promise<boolean> {
  return (await payInvoice(invoiceId, by)).marked
}

/** The same, with what happened to the two families' contacts. */
export async function payInvoice(
  invoiceId: number, by: 'operator' | 'sms',
): Promise<{ marked: boolean; release: ContactRelease }> {
  const { data } = await supabaseAdmin()
    .from('invoices')
    .update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: by })
    .eq('id', invoiceId)
    .neq('status', 'paid')
    .select('id')
    .throwOnError()

  // A paid invoice always produces a payout, whichever route marked it paid.
  // Asked for even when it was paid already, so a payout that failed the first
  // time is made now. Imported here to keep the module cycle out of it.
  const { createPayoutForInvoice } = await import('@/lib/payouts/service')
  return { release: await createPayoutForInvoice(invoiceId), marked: data.length > 0 }
}

export async function markOutboxSent(outboxId: number): Promise<void> {
  await supabaseAdmin()
    .from('outbox')
    .update({ status: 'sent', sent_at: new Date().toISOString() })
    .eq('id', outboxId)
    .throwOnError()
}
