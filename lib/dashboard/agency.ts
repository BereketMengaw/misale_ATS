import { requireOperator } from '@/lib/auth/operator'
import { isPayable, type PayoutProvider } from '@/lib/candidates/payout-details'
import { planMonths, type SkippedInvoice } from '@/lib/invoices/service'
import { formatEtb } from '@/lib/money/commission'
import { sumCents } from '@/lib/money/month'
import { workerPay } from '@/lib/money/flyers'
import { addDays, addisToday, daysLate } from '@/lib/plan/week'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import { collectSources } from './sources'

/** The agency desk's part of Today: calls, flyers, pay and tasks. */

export type AgencyDecision =
  | { kind: 'call-back'; key: string; title: string; detail: string; leadId: number; phone: string; late: boolean }
  | { kind: 'new-lead'; key: string; title: string; detail: string; leadId: number; phone: string }
  | { kind: 'review-photos'; key: string; title: string; detail: string; campaignId: number; count: number }
  | { kind: 'pay-worker'; key: string; title: string; detail: string; workerId: number; owedCents: number }
  | { kind: 'task'; key: string; title: string; detail: string; taskId: number; late: boolean }
  /** `count` is how many the button will make. `blocked` needs fixing first, and may be all there is. */
  | { kind: 'invoices-not-made'; key: string; title: string; detail: string; period: string; count: number; blocked: SkippedInvoice[] }
  | { kind: 'payouts-due'; key: string; title: string; detail: string; count: number; netCents: number; noAccount: number }
  | { kind: 'unmatched-payments'; key: string; title: string; detail: string; count: number }

type PayTo = {
  payout_provider: PayoutProvider | null; payout_account: string | null
  payout_name: string | null; payout_bank: string | null
}
type CallRow = {
  id: number; parent_name: string | null; phone: string; grade: string | null; subject: string | null
  area: string | null; status: string; call_back_on: string | null
}

/** "December", from "2026-12". */
function monthName(period: string): string {
  return new Date(`${period}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/** `calls` go near the top, because a parent rings somebody else by tomorrow. */
export async function loadAgencyDecisions(): Promise<{
  calls: AgencyDecision[]
  rest: AgencyDecision[]
  problems: string[]
}> {
  await requireOperator()
  const db = supabaseAdmin()
  const { load, problems } = collectSources()
  const today = addisToday()

  const thisMonth = today.slice(0, 7)
  const lastMonth = addDays(`${thisMonth}-01`, -1).slice(0, 7)

  const [leads, photos, owed, tasks, months, payouts, unmatched] = await Promise.all([
    load('leads', () => allRows<CallRow>((from, to) =>
      db
        .from('leads')
        .select('id, parent_name, phone, grade, subject, area, status, call_back_on')
        .or(`status.eq.new,and(status.eq.call_back,call_back_on.lte.${today})`)
        .order('call_back_on', { ascending: true, nullsFirst: false }).order('id')
        .range(from, to)), []),
    load('flyer photos', () => allRows<{ campaign_id: number; campaigns: { name: string } }>((from, to) =>
      db.from('flyer_assignments').select('campaign_id, campaigns(name)')
        .eq('status', 'submitted').order('submitted_at').order('id').range(from, to)), []),
    load('flyer workers to pay', () => allRows<{ worker_id: number; pay_cents: number; status: string; paid_at: string | null; flyer_workers: { full_name: string } }>(
      (from, to) =>
        db.from('flyer_assignments').select('worker_id, pay_cents, status, paid_at, flyer_workers(full_name)')
          .eq('status', 'approved').is('paid_at', null).order('worker_id').order('id').range(from, to)), []),
    load('your tasks', () => allRows<{ id: number; title: string; due_on: string }>((from, to) =>
      db.from('tasks').select('id, title, due_on').is('done_at', null).lte('due_on', today)
        .order('due_on').order('id').range(from, to)), []),
    // Last month too: forgetting it is the costliest miss, and on the 1st it
    // would otherwise drop out of sight.
    load('invoices to make', () => planMonths([lastMonth, thisMonth]), []),
    load('tutor payments to send', () => allRows<{ net_cents: number; candidates: PayTo | null }>((from, to) =>
      db.from('payouts').select('net_cents, candidates(payout_provider, payout_account, payout_name, payout_bank)').eq('status', 'due')
        .lte('due_on', today).order('id').range(from, to)), []),
    load('unmatched payments', async () => (await db.from('payments').select('id', { count: 'exact', head: true })
      .is('invoice_id', null).is('prepayment_id', null).neq('matched_by', 'operator').throwOnError()).count, 0),
  ])

  const calls: AgencyDecision[] = leads.map((l) => {
    const who = l.parent_name ?? l.phone
    const detail = [l.grade, l.subject, l.area].filter(Boolean).join(' · ') || l.phone
    if (l.status === 'new') {
      return { kind: 'new-lead', key: `lead-${l.id}`, title: `New lead: ${who}`, detail, leadId: l.id, phone: l.phone }
    }
    const late = daysLate(l.call_back_on!, today)
    return {
      kind: 'call-back', key: `call-${l.id}`, title: `Call ${who} back`,
      detail: `${detail} · ${late > 0 ? `${days(late)} late` : 'today'}`,
      leadId: l.id, phone: l.phone, late: late > 0,
    }
  })

  const rest: AgencyDecision[] = []

  for (const m of months) {
    const count = m.toBill.length
    const blocked = m.skipped.filter((x) => x.code === 'no-parent' || x.code === 'nothing-to-bill')
    if (count + blocked.length === 0) continue
    const name = monthName(m.period)
    rest.push({
      kind: 'invoices-not-made', key: `invoices-${m.period}`,
      title: count > 0
        ? `${name} invoices are not made yet`
        : `${blocked.length} famil${blocked.length === 1 ? 'y' : 'ies'} cannot be billed for ${name}`,
      detail: [
        count > 0 ? `${count} to make` : '',
        ...blocked.map((b) => `${b.job}: ${b.reason}`),
      ].filter(Boolean).join(' · '),
      period: m.period, count, blocked,
    })
  }

  if (payouts.length > 0) {
    const netCents = sumCents(payouts.map((p) => p.net_cents))
    const noAccount = payouts.filter((p) => !p.candidates || !isPayable({
      provider: p.candidates.payout_provider, account: p.candidates.payout_account,
      name: p.candidates.payout_name, bank: p.candidates.payout_bank,
    })).length
    rest.push({
      kind: 'payouts-due', key: 'payouts-due',
      title: `${payouts.length} tutor payment${payouts.length === 1 ? '' : 's'} to send`,
      detail: `${formatEtb(netCents)} ETB${noAccount > 0 ? ` · ${noAccount} with no account to pay into` : ''}`,
      count: payouts.length, netCents, noAccount,
    })
  }

  if (unmatched) {
    rest.push({
      kind: 'unmatched-payments', key: 'unmatched-payments',
      title: `${unmatched} payment${unmatched === 1 ? '' : 's'} arrived and did not match a bill`,
      detail: 'Attach each one on Money', count: unmatched,
    })
  }

  const byCampaign = new Map<number, { name: string; count: number }>()
  for (const p of photos) {
    const c = byCampaign.get(p.campaign_id) ?? { name: p.campaigns.name, count: 0 }
    c.count += 1
    byCampaign.set(p.campaign_id, c)
  }
  for (const [campaignId, c] of byCampaign) {
    rest.push({
      kind: 'review-photos', key: `photos-${campaignId}`,
      title: `${c.count} flyer photo${c.count === 1 ? '' : 's'} to check`,
      detail: c.name, campaignId, count: c.count,
    })
  }

  for (const workerId of new Set(owed.map((o) => o.worker_id))) {
    const rows = owed.filter((o) => o.worker_id === workerId)
    const pay = workerPay(rows.map((r) => ({ status: r.status, payCents: Number(r.pay_cents), paidAt: r.paid_at })))
    if (pay.owedCents === 0) continue
    rest.push({
      kind: 'pay-worker', key: `pay-${workerId}`,
      title: `Pay ${rows[0].flyer_workers.full_name} ${formatEtb(pay.owedCents)} ETB`,
      detail: `${pay.owedSchools} school${pay.owedSchools === 1 ? '' : 's'} approved`,
      workerId, owedCents: pay.owedCents,
    })
  }

  for (const t of tasks) {
    const late = daysLate(t.due_on, today)
    rest.push({
      kind: 'task', key: `task-${t.id}`, title: t.title,
      detail: late > 0 ? `${days(late)} late` : 'Due today', taskId: t.id, late: late > 0,
    })
  }

  return { calls, rest, problems }
}
