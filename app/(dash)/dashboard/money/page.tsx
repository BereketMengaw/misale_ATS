import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import { collectSources } from '@/lib/dashboard/sources'
import { formatEtb } from '@/lib/money/commission'
import { isOverdue, periodKey } from '@/lib/money/invoice'
import { total, type Payout } from '@/lib/money/payout'
import { invoiceLabel } from '@/lib/ui/labels'
import { ActionForm, Badge, Card, EmptyState, LoadError, PageHeader, PageShell, Stat, Table, Tabs, Td, Th, Thead, Tr } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { dayLabel } from '@/components/day'
import { GenerateForm, QueueAllForm } from '@/components/money/invoice-forms'
import { QueueForm } from '@/components/money/queue-invoice'
import { MonthView } from '@/components/money/month'
import { settleInvoice } from './actions'
import { Unmatched } from './unmatched'
import { Payouts } from './payouts'
import { Prepayments } from './prepayments'
import { hasSomewhereToPay, paymentDetails } from '@/lib/settings/payment-details'
import { prepaymentTotals, type CountablePrepayment } from '@/lib/money/prepayment'

export const dynamic = 'force-dynamic'

/**
 * Invoices and payouts. The send queue used to live here, below the stats and
 * above the invoice table — the most time-critical thing in the app, on a page
 * called Money. It is on Today now.
 */
export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  await requireOperator()
  const { tab = 'invoices', month = '' } = await searchParams
  const db = supabaseAdmin()
  const now = new Date()

  // Each part on its own, and null when it could not be read: a failed query must
  // never look like "nothing owed". Every row, because a total of the newest
  // hundred is a wrong amount of money.
  const { load } = collectSources()
  const [invoices, payoutRows, prepaymentRows, unmatched, details, rule] = await Promise.all([
    load('invoices', () => allRows<any>((a, b) =>
      db.from('invoices')
        .select('*, clients(full_name, phone, telegram_id), placements(contacts_released_at, candidates(full_name, chat_id))')
        .order('issued_on', { ascending: false }).order('id', { ascending: false }).range(a, b)), null),
    load('payouts', () => allRows<any>((a, b) =>
      db.from('payouts')
        .select('*, candidates(full_name, phone, chat_id, payout_provider, payout_account, payout_name, payout_bank), invoices(reference, period)')
        .order('status').order('due_on').order('id').range(a, b)), null),
    load('pre-payments', () => allRows<any>((a, b) =>
      db.from('prepayments')
        .select('*, candidates(full_name, phone, payout_provider, payout_account, payout_bank), placements(job_posts(subject))')
        .order('status').order('due_on').order('id').range(a, b)), null),
    load('unmatched payments', async () => {
      const { count } = await db.from('payments')
        .select('id', { count: 'exact', head: true })
        .is('invoice_id', null).is('prepayment_id', null).neq('matched_by', 'operator')
        .throwOnError()
      return count
    }, null),
    load('payment details', paymentDetails, null),
    load('contact setting', async () => {
      const { data } = await db.from('settings').select('value').eq('key', 'contact_release').maybeSingle().throwOnError()
      return (data?.value as { rule?: string } | null)?.rule ?? 'after_first_payment'
    }, null),
  ])

  const rows = invoices ?? []
  const payouts = payoutRows ?? []
  const prepayments = prepaymentRows ?? []

  const drafts = rows.filter((i) => i.status === 'draft' && !i.part_month).length
  const isOpen = (i: { status: string }) => i.status !== 'paid' && i.status !== 'cancelled'
  // Everything still open, however old, and the newest hundred of the rest.
  const shown = rows.filter((i, n) => n < 100 || isOpen(i))
  const unpaid = rows.filter((i) => i.status !== 'paid' && i.status !== 'cancelled')
  const owed = unpaid.reduce((t, i) => t + Number(i.gross_cents), 0)
  const late = unpaid.filter((i) => isOverdue(new Date(`${i.due_on}T00:00:00Z`), null, now)).length
  const yours = rows
    .filter((i) => i.status === 'paid')
    .reduce((t, i) => t + Number(i.commission_cents), 0)

  const due = payouts.filter((p) => p.status === 'due')
  const owedToTutors = total(
    due.map(
      (p): Payout => ({
        invoiceId: p.invoice_id,
        grossCents: Number(p.gross_cents),
        commissionCents: Number(p.commission_cents),
        netCents: Number(p.net_cents),
      }),
    ),
  ).netCents

  // The tutors' side of the ledger, which used to be tracked nowhere at all.
  const owedByTutors = prepaymentTotals(
    prepayments.map(
      (p): CountablePrepayment => ({
        amountCents: Number(p.amount_cents),
        status: p.status,
        dueOn: new Date(`${p.due_on}T00:00:00Z`),
        paidAt: p.paid_at ? new Date(p.paid_at) : null,
        notified: Boolean(p.notified_at),
      }),
    ),
    now,
  )

  const canAsk = details !== null && hasSomewhereToPay(details)

  return (
    <PageShell>
      <PageHeader
        title="Money"
        subtitle="What families owe you, and what you owe tutors. Messages to send are on Today."
        action={tab === 'invoices' ? <GenerateForm period={periodKey(now.getUTCFullYear(), now.getUTCMonth() + 1)} /> : undefined}
      />

      {details === null && <LoadError what="your payment account" />}

      {details !== null && !canAsk && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          No payment account is set, so every invoice goes out without one — the family is told what
          they owe and not where to send it.{' '}
          <Link href="/dashboard/settings" className="font-semibold underline">
            Add it under Settings
          </Link>
          .
        </p>
      )}

      {tab !== 'month' && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Owed to you"
          value={invoices ? `${formatEtb(owed)} ETB` : 'Not known'}
          sub={!invoices ? 'Could not load' : `${unpaid.length} unpaid${late ? ` · ${late} late` : ''}`}
        />
        <Stat label="Your commission, paid" value={invoices ? `${formatEtb(yours)} ETB` : 'Not known'} tone={invoices ? 'good' : undefined} sub={invoices ? undefined : 'Could not load'} />
        <Stat
          label="Pre-payments owed"
          value={prepaymentRows ? `${formatEtb(owedByTutors.outstandingCents)} ETB` : 'Not known'}
          sub={
            !prepaymentRows ? 'Could not load' : owedByTutors.overdue
              ? `${owedByTutors.overdue} late`
              : owedByTutors.awaitingDetails
                ? `${owedByTutors.awaitingDetails} not asked`
                : `${owedByTutors.due} asked`
          }
          tone={owedByTutors.overdue ? 'warn' : undefined}
        />
        <Stat
          label="Owed to tutors"
          value={payoutRows ? `${formatEtb(owedToTutors)} ETB` : 'Not known'}
          sub={!payoutRows ? 'Could not load' : `${due.length} payout${due.length === 1 ? '' : 's'} due`}
          tone={due.length ? 'warn' : undefined}
        />
      </div>}

      <Tabs
        label="Money"
        items={[
          { href: '/dashboard/money', label: 'Invoices', active: tab === 'invoices', count: invoices && rows.length },
          { href: '/dashboard/money?tab=month', label: 'Month', active: tab === 'month' },
          { href: '/dashboard/money?tab=payouts', label: 'Payouts', active: tab === 'payouts', count: payoutRows && payouts.length },
          { href: '/dashboard/money?tab=prepayments', label: 'Pre-payments', active: tab === 'prepayments', count: prepaymentRows && prepayments.length },
          { href: '/dashboard/money?tab=unmatched', label: 'Unmatched payments', active: tab === 'unmatched', count: unmatched, urgent: true },
        ]}
      />

      {tab === 'month' ? <MonthView month={month} /> : <Card>
        <div className="p-4">
          {tab === 'payouts' && (payoutRows ? <Payouts rows={payouts} /> : <LoadError what="the payouts" />)}
          {tab === 'prepayments' && (prepaymentRows ? <Prepayments rows={prepayments} now={now} canAsk={canAsk} /> : <LoadError what="the pre-payments" />)}
          {tab === 'unmatched' && <Unmatched />}
          {tab === 'invoices' &&
            (!invoices ? <LoadError what="the invoices" /> : rows.length === 0 ? (
              <EmptyState>
                No invoices yet. Once a month, choose the month at the top and tap Make invoices. Each running placement gets one.
              </EmptyState>
            ) : (
              <>
              <QueueAllForm count={drafts} />
              <Table>
                <Thead>
                  <Th>Reference</Th>
                  <Th>Parent</Th>
                  <Th>Tutor</Th>
                  <Th>Month</Th>
                  <Th align="right">Amount</Th>
                  <Th>Due</Th>
                  <Th>Status</Th>
                  <Th align="right">Do</Th>
                </Thead>
                <tbody className="block lg:table-row-group">
                  {shown.map((i) => {
                    const client = i.clients as unknown as { full_name: string } | null
                    const placement = i.placements as unknown as { candidates: { full_name: string | null } | null } | null
                    const overdue = isOverdue(
                      new Date(`${i.due_on}T00:00:00Z`),
                      i.paid_at ? new Date(i.paid_at) : null,
                      now,
                    )
                    const status = invoiceLabel(i.status, overdue)
                    return (
                      <Tr key={i.id} id={`invoice-${i.id}`}>
                        <Td className="font-mono text-xs" label="Reference">{i.reference}</Td>
                        <Td label="Parent" className="font-semibold lg:font-normal">{client?.full_name ?? '—'}</Td>
                        <Td label="Tutor" className="text-neutral-600">{placement?.candidates?.full_name ?? '—'}</Td>
                        <Td label="Month" className="text-neutral-600">{i.period}</Td>
                        <Td align="right" label="Amount">{formatEtb(Number(i.gross_cents))}</Td>
                        <Td label="Due" className={overdue ? 'font-semibold text-red-700' : 'text-neutral-600'}>
                          {dayLabel(i.due_on)}
                          {overdue && ' · late'}
                        </Td>
                        <Td label="Status">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          {i.part_month && i.status === 'draft' && <span className="block text-xs text-amber-800">Part month{/ of /.test(i.description ?? '') && `: ${i.description}`}. Check the amount.</span>}
                        </Td>
                        <Td align="right">
                          {i.status === 'paid' || i.status === 'cancelled' ? (
                            <span className="hidden text-neutral-500 lg:inline">—</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 pt-1 lg:justify-end lg:pt-0">
                              <QueueForm invoice={i} chase={overdue} variant="secondary" size="sm" />
                              <ActionForm action={settleInvoice} fields={{ invoiceId: i.id }} keep about={`${i.reference}, ${client?.full_name ?? 'no parent'}`}>
                                <Button variant="secondary" size="sm" pendingLabel="Saving…" confirm={paidQuestion(i, rule)}>
                                  Mark paid
                                </Button>
                              </ActionForm>
                            </div>
                          )}
                        </Td>
                      </Tr>
                    )
                  })}
                </tbody>
              </Table>
              </>
            ))}
        </div>
      </Card>}
    </PageShell>
  )
}

type PaidFacts = {
  reference: string; gross_cents: number | string; net_cents: number | string
  clients: { full_name: string; telegram_id: number | null } | null
  placements: { contacts_released_at: string | null; candidates: { full_name: string | null; chat_id: number | null } | null } | null
}

/** The first payment also gives the tutor and the parent each other's numbers, so he is told before he taps. */
function paidQuestion(i: PaidFacts, rule: string | null): string {
  const parent = i.clients?.full_name ?? 'the parent'
  const tutor = i.placements?.candidates?.full_name ?? 'the tutor'
  const releases = i.placements && !i.placements.contacts_released_at && rule !== 'on_hire' && rule !== 'never'
  return [
    `Is ${formatEtb(Number(i.gross_cents))} ETB from ${parent} in your account? (${i.reference})`,
    releases
      ? [
          rule === null ? 'If this is the first payment, it shares their phone numbers:' : 'This is the first payment, so it shares their phone numbers:',
          i.placements?.candidates?.chat_id
            ? `- ${tutor} gets ${parent}'s number on Telegram now.`
            : `- ${tutor} is not on Telegram. Give them ${parent}'s number yourself.`,
          i.clients?.telegram_id
            ? `- ${parent} gets ${tutor}'s number on Telegram now.`
            : `- The message with ${tutor}'s number goes to Messages to send.`,
        ].join('\n')
      : null,
    `You will then owe ${tutor} ${formatEtb(Number(i.net_cents))} ETB. This cannot be undone.`,
  ].filter(Boolean).join('\n\n')
}
