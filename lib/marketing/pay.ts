import { formatEtb } from '@/lib/money/commission'
import { workerPay } from '@/lib/money/flyers'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'

export type Settled = { ok: true; cents: number; schools: number } | { ok: false; error: string }

type Owed = { id: number; pay_cents: number; status: string; paid_at: string | null }

const payOf = (rows: Owed[]) =>
  workerPay(rows.map((r) => ({ status: r.status, payCents: Number(r.pay_cents), paidAt: r.paid_at })))

/**
 * Marks what a worker is owed as paid.
 *
 * A photo approved after the page was opened must not be settled by money that
 * was counted before it, so the figure he saw is compared first, and then only
 * the rows that made up that figure are written. `paid_at is null` is in the
 * write itself, so a second tap has nothing to change.
 */
export async function settleWorker(
  workerId: number,
  ref: string | null,
  expectedCents: number | null,
): Promise<Settled> {
  const db = supabaseAdmin()

  const rows = await allRows<Owed>((from, to) =>
    db
      .from('flyer_assignments')
      .select('id, pay_cents, status, paid_at')
      .eq('worker_id', workerId)
      .eq('status', 'approved')
      .is('paid_at', null)
      .order('id')
      .range(from, to))
  if (rows.length === 0) return { ok: true, cents: 0, schools: 0 }

  const owed = payOf(rows).owedCents
  if (expectedCents !== null && expectedCents !== owed) {
    return {
      ok: false,
      error: `This worker is now owed ${formatEtb(owed)} ETB, not ${formatEtb(expectedCents)}. Check the amount and try again.`,
    }
  }

  const { data, error } = await db
    .from('flyer_assignments')
    .update({ paid_at: new Date().toISOString(), paid_ref: ref })
    .eq('worker_id', workerId)
    .eq('status', 'approved')
    .is('paid_at', null)
    .in('id', rows.map((r) => r.id))
    .select('id, pay_cents, status, paid_at')
  if (error) return { ok: false, error: error.message }

  const paid = payOf(data as Owed[])
  return { ok: true, cents: paid.paidCents, schools: paid.paidSchools }
}
