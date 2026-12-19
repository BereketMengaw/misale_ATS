import { requireOperator } from '@/lib/auth/operator'
import { parsePeriod, periodKey } from '@/lib/money/invoice'
import { monthBounds, sumCents, type MonthSummary } from '@/lib/money/month'
import { addisToday } from '@/lib/plan/week'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'

/** One month, as "2026-12". Anything that is not a month means this one. */
export async function loadMonth(month: string): Promise<MonthSummary> {
  await requireOperator()
  const db = supabaseAdmin()

  const parsed = parsePeriod(month) ?? parsePeriod(addisToday().slice(0, 7))!
  const period = periodKey(parsed.year, parsed.month)
  const { from, to } = monthBounds(parsed.year, parsed.month)
  // `to` is an instant; a last day is a date, so it needs the date form.
  const firstOfNext = addisToday(new Date(to))

  const [paid, unpaid, prepaid, flyers, decided, { count: ended, error }] = await Promise.all([
    allRows<{ commission_cents: number }>((a, b) =>
      db.from('invoices').select('commission_cents').eq('status', 'paid')
        .gte('paid_at', from).lt('paid_at', to).order('id').range(a, b)),
    allRows<{ commission_cents: number }>((a, b) =>
      db.from('invoices').select('commission_cents').eq('period', period)
        .in('status', ['draft', 'sent']).order('id').range(a, b)),
    allRows<{ amount_cents: number }>((a, b) =>
      db.from('prepayments').select('amount_cents').eq('status', 'paid')
        .gte('paid_at', from).lt('paid_at', to).order('id').range(a, b)),
    allRows<{ pay_cents: number }>((a, b) =>
      db.from('flyer_assignments').select('pay_cents')
        .gte('paid_at', from).lt('paid_at', to).order('id').range(a, b)),
    allRows<{ status: string }>((a, b) =>
      db.from('leads').select('status').in('status', ['won', 'lost'])
        .gte('decided_at', from).lt('decided_at', to).order('id').range(a, b)),
    db.from('placements').select('id', { count: 'exact', head: true }).eq('status', 'ended')
      .gte('ends_on', `${period}-01`).lt('ends_on', firstOfNext),
  ])
  if (error) throw new Error(error.message)

  return {
    period,
    commissionCents: sumCents(paid.map((i) => i.commission_cents)),
    invoicesPaid: paid.length,
    prepaymentCents: sumCents(prepaid.map((p) => p.amount_cents)),
    flyerPayCents: sumCents(flyers.map((f) => f.pay_cents)),
    unpaidCommissionCents: sumCents(unpaid.map((i) => i.commission_cents)),
    familiesWon: decided.filter((l) => l.status === 'won').length,
    familiesLost: decided.filter((l) => l.status === 'lost').length,
    placementsEnded: ended ?? 0,
  }
}
