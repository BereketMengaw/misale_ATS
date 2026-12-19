'use server'

import { revalidatePath } from 'next/cache'
import type { ActionState } from '@/components/ui/action-form'
import { notReachedSentence, type ReachState } from '@/lib/action-state'
import { currentOperator, NOT_OPERATOR } from '@/lib/auth/operator'
import {
  generateMonth, markInvoicePaid, payInvoice, queueAllDrafts, queueInvoiceMessage,
  type FlaggedInvoice, type QueueAllResult, type SkippedInvoice,
} from '@/lib/invoices/service'
import { parsePeriod } from '@/lib/money/invoice'
import { supabaseAdmin } from '@/lib/supabase/admin'

export type GenerateState = {
  error?: string
  ok?: string
  /** Who was not billed and why, to list with a link to each job. */
  skipped?: SkippedInvoice[]
  /** Charged by the lesson, because they did not run the whole month. */
  flagged?: FlaggedInvoice[]
}

export async function generateInvoices(_prev: GenerateState, formData: FormData): Promise<GenerateState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const period = String(formData.get('period') ?? '').trim()
  const result = await generateMonth(period)
  if (result.error) return { error: result.error }

  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  const skipped = result.skipped.length
  return {
    ok:
      `${result.created} invoice${result.created === 1 ? '' : 's'} created` +
      (skipped ? ` · ${skipped} skipped` : '') +
      (result.flagged.length ? ` · ${result.flagged.length} to check before sending` : ''),
    skipped: result.skipped,
    flagged: result.flagged,
  }
}

export type QueueAllState = ActionState & { left?: QueueAllResult['left'] }

/** Every draft invoice, or one month's if `period` is given. */
export async function queueAllInvoices(_prev: QueueAllState, formData: FormData): Promise<QueueAllState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const period = String(formData.get('period') ?? '').trim() || null
  if (period && !parsePeriod(period)) return { error: 'That is not a month.' }

  let result: QueueAllResult
  try {
    result = await queueAllDrafts(period)
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  const { queued, telegram, left } = result
  if (queued + telegram + left.length === 0) return { ok: 'No invoices are waiting.' }
  return {
    ok: [
      queued > 0 ? `${queued} added to To send.` : '',
      telegram > 0 ? `${telegram} sent on Telegram.` : '',
      left.length > 0 ? `${left.length} left for you to check.` : '',
    ].filter(Boolean).join(' '),
    left,
  }
}

export async function queueMessage(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const invoiceId = Number(formData.get('invoiceId'))
  const chase = formData.get('chase') === '1'
  if (invoiceId) await queueInvoiceMessage(invoiceId, chase)
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/** Bill one family, or chase them. Fields: `invoiceId`, `chase` (1 to chase). */
export async function queueInvoice(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const invoiceId = Number(formData.get('invoiceId'))
  const chase = formData.get('chase') === '1'
  if (!invoiceId) return { error: 'Missing invoice.' }

  const result = await queueInvoiceMessage(invoiceId, chase).catch((err: unknown) => {
    console.error('queueInvoice failed', err instanceof Error ? err.message : err)
    return { ok: false as const, reason: 'Something went wrong. Look in To send before you try again.' }
  })
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  if (!result.ok) return { error: result.reason }
  if (result.via !== 'already') {
    return { ok: result.via === 'telegram' ? 'Sent on Telegram.' : 'Added to To send.' }
  }
  if (result.waiting) return { ok: 'Already in To send.' }
  return { ok: chase ? 'You already chased this in the last hour.' : 'You already did this a moment ago.' }
}

export async function markPaid(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const invoiceId = Number(formData.get('invoiceId'))
  if (invoiceId) await markInvoicePaid(invoiceId, 'operator')
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/**
 * Mark paid. The first payment also gives the tutor and the family each other's
 * numbers, and this says whether they got them. Field: `invoiceId`.
 */
export async function settleInvoice(_prev: ActionState, formData: FormData): Promise<ReachState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const invoiceId = Number(formData.get('invoiceId'))
  if (!invoiceId) return { error: 'Missing invoice.' }

  let result
  try {
    const { data: invoice } = await supabaseAdmin()
      .from('invoices').select('status').eq('id', invoiceId).maybeSingle().throwOnError()
    if (!invoice) return { error: 'That invoice was not found.' }
    if (invoice.status === 'cancelled') return { error: 'It was cancelled, so it cannot be marked paid.' }
    result = await payInvoice(invoiceId, 'operator')
  } catch (err) {
    // Not refreshed: the button has to stay, because tapping it again finishes the job.
    console.error('settleInvoice failed', err instanceof Error ? err.message : err)
    return { error: 'This did not finish. Tap Mark paid again. Nothing is done twice.' }
  }
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  const paid = result.marked ? 'Marked paid.' : 'It was already marked paid.'
  const { release } = result
  if (!release.released) return { ok: paid, reached: [], notReached: [] }

  const { tutorName, told, family } = release
  const notReached = told && !told.ok ? [{ name: tutorName, reason: told.reason }] : []
  return {
    ok: [
      paid,
      !told ? `${tutorName} was not given the family's number, because none is saved.`
      : told.ok ? `${tutorName} was sent the family's contacts.`
      : `${notReachedSentence(notReached)} Give them the family's contacts yourself.`,
      family === 'telegram' ? "The family was sent the tutor's contacts."
      : family === 'queue' ? "The tutor's contacts for the family are in To send."
      : "The family was not sent the tutor's contacts. Tell them yourself.",
    ].join(' '),
    reached: told?.ok ? [tutorName] : [],
    notReached,
  }
}

/** Attach an unmatched payment to an invoice. One tap. */
export async function attachToInvoice(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const paymentId = Number(formData.get('paymentId'))
  const invoiceId = Number(formData.get('invoiceId'))
  if (!paymentId || !invoiceId) return

  const { attachPayment } = await import('@/lib/payments/service')
  await attachPayment(paymentId, invoiceId)
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/** Not money for us — a refund, or a transfer between the operator's accounts. */
export async function dismiss(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const paymentId = Number(formData.get('paymentId'))
  if (!paymentId) return

  const { dismissPayment } = await import('@/lib/payments/service')
  await dismissPayment(paymentId)
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/** Kept for a form that shows no result. Use settlePayout, which can refuse out loud. */
export async function payTutor(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  await settlePayout({}, formData)
}

/** The operator has actually sent the tutor their money. Fields: `payoutId`, `txnRef`. */
export async function settlePayout(_prev: ActionState, formData: FormData): Promise<ReachState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const payoutId = Number(formData.get('payoutId'))
  const txnRef = String(formData.get('txnRef') ?? '').trim() || null
  if (!payoutId) return { error: 'Missing payment.' }

  const { markPayoutPaid } = await import('@/lib/payouts/service')
  let result
  try {
    result = await markPayoutPaid(payoutId, txnRef)
  } catch (err) {
    console.error('settlePayout failed', err instanceof Error ? err.message : err)
    return { error: 'Something went wrong. Check whether it says paid before you try again.' }
  }
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  if (result.outcome === 'not-found') return { error: 'That payment was not found.' }
  if (result.outcome === 'already') return { ok: 'It was already marked paid.' }
  if (result.outcome === 'no-account') {
    return {
      error: `${result.name} has no account saved, so this is not marked paid. Add the account on their page in People, or ask them to tap Payment details in the bot.`,
    }
  }
  const { name, told } = result
  if (told.ok) return { ok: `Marked paid. ${name} was told.`, reached: [name], notReached: [] }
  const notReached = [{ name, reason: told.reason }]
  return { ok: `Marked paid. ${notReachedSentence(notReached)} Tell them yourself.`, reached: [], notReached }
}

// ---------------------------------------------------------------------------
// The tutor's pre-payment
// ---------------------------------------------------------------------------

/**
 * Send the tutor the figure, the account and their code — or chase it.
 *
 * Silently does nothing when no account is configured. The page checks the same
 * condition and hides the button behind a warning, so this is the backstop
 * rather than the message: a request for money that cannot say where it goes
 * must not leave the building.
 */
export async function askPrepayment(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const prepaymentId = Number(formData.get('prepaymentId'))
  const chase = formData.get('chase') === '1'
  if (!prepaymentId) return

  const { notifyPrepayment } = await import('@/lib/prepayments/service')
  await notifyPrepayment(prepaymentId, chase)
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/** Ask a tutor for their pre-payment, or chase it. Fields: `prepaymentId`, `chase` (1 to chase). */
export async function requestPrepayment(_prev: ActionState, formData: FormData): Promise<ReachState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const prepaymentId = Number(formData.get('prepaymentId'))
  const chase = formData.get('chase') === '1'
  if (!prepaymentId) return { error: 'Missing pre-payment.' }

  const { askForPrepayment } = await import('@/lib/prepayments/service')
  let result
  try {
    result = await askForPrepayment(prepaymentId, chase)
  } catch (err) {
    console.error('requestPrepayment failed', err instanceof Error ? err.message : err)
    return { error: 'Something went wrong. The tutor may not have been asked.' }
  }
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  if (result.ok) {
    return { ok: chase ? `${result.name} was reminded.` : `${result.name} was asked.`, reached: [result.name], notReached: [] }
  }
  return {
    error: result.reason,
    reached: result.asked ? [result.asked] : [],
    notReached: result.notReached ? [result.notReached] : [],
  }
}

export async function markPrepaymentSettled(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const prepaymentId = Number(formData.get('prepaymentId'))
  if (!prepaymentId) return

  const { markPrepaymentPaid } = await import('@/lib/prepayments/service')
  await markPrepaymentPaid(prepaymentId, 'operator')
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/** Not owed after all. Recorded, not deleted — the books still explain themselves. */
export async function waiveCharge(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const prepaymentId = Number(formData.get('prepaymentId'))
  if (!prepaymentId) return

  const { waivePrepayment } = await import('@/lib/prepayments/service')
  await waivePrepayment(prepaymentId, 'waived by the operator')
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

/** Attach an unmatched payment to a tutor's pre-payment instead of an invoice. */
export async function attachToPrepayment(formData: FormData): Promise<void> {
  if (!(await currentOperator())) return
  const paymentId = Number(formData.get('paymentId'))
  const prepaymentId = Number(formData.get('prepaymentId'))
  if (!paymentId || !prepaymentId) return

  const { attachPaymentToPrepayment } = await import('@/lib/prepayments/service')
  await attachPaymentToPrepayment(paymentId, prepaymentId)
  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')
}

export type RaiseState = { error?: string; ok?: string }

/**
 * Raise the pre-payment on any placement that has not got one.
 *
 * Needed because the charge is raised at the hire, so every placement made
 * before that existed has none — and a hire whose pre-payment step failed
 * would otherwise never be noticed. Safe to press twice.
 */
export async function raisePrepayments(_prev: RaiseState, _formData: FormData): Promise<RaiseState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const { raiseMissingPrepayments } = await import('@/lib/prepayments/service')
  const result = await raiseMissingPrepayments()

  revalidatePath('/dashboard/money')
  revalidatePath('/dashboard')

  if (result.created === 0 && result.skipped.length === 0) {
    return { ok: 'Every placement already has one.' }
  }

  // Named, not counted: "1 skipped" tells him nothing he can act on.
  const problems = result.skipped.map((s) => `${s.tutor} — ${s.reason}`).join('; ')
  return {
    ok:
      `${result.created} raised` +
      (problems ? ` · not raised for ${problems}` : ''),
  }
}
