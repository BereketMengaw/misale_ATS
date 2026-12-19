import { formatEtb } from '@/lib/money/commission'
import { destinationLabel, isPayable, type PayoutProvider } from '@/lib/candidates/payout-details'
import { reconciles, total, type Payout } from '@/lib/money/payout'
import Link from '@/components/link'
import { ActionForm, Badge, EmptyState, Table, Td, Th, Thead, Tr } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/styles'
import { settlePayout } from './actions'

export type PayoutRow = {
  id: number
  invoice_id: number
  candidate_id: number
  gross_cents: number | string
  commission_cents: number | string
  net_cents: number | string
  status: string
  txn_ref: string | null
  candidates: unknown
  invoices: unknown
}

/**
 * Payouts due, and the books.
 *
 * A payout exists only once its invoice is PAID, so nothing here is money the
 * agency has not already received.
 */
export function Payouts({ rows }: { rows: PayoutRow[] }) {
  if (rows.length === 0) {
    return <EmptyState>No payouts yet. One appears the moment an invoice is paid.</EmptyState>
  }

  const asPayouts = (r: PayoutRow[]): Payout[] =>
    r.map((p) => ({
      invoiceId: p.invoice_id,
      grossCents: Number(p.gross_cents),
      commissionCents: Number(p.commission_cents),
      netCents: Number(p.net_cents),
    }))

  const books = total(asPayouts(rows))

  return (
    <div className="space-y-3">
      <Table>
        <Thead>
          <Th>Tutor</Th>
          <Th>Paid into</Th>
          <Th>Invoice</Th>
          <Th align="right">Collected</Th>
          <Th align="right">Your cut</Th>
          <Th align="right">To pay</Th>
          <Th align="right">Status</Th>
        </Thead>
        <tbody className="block lg:table-row-group">
          {rows.map((p) => {
            const tutor = p.candidates as {
              full_name: string | null
              phone: string | null
              chat_id: number | null
              payout_provider: string | null
              payout_account: string | null
              payout_name: string | null
              payout_bank: string | null
            } | null
            const inv = p.invoices as { reference: string; period: string } | null

            // `payouts` has always known the figure to the cent and never where
            // to send it. A row with no destination is not payable, and saying
            // so here is more use than a Mark paid button that lies.
            const destination = {
              provider: (tutor?.payout_provider ?? null) as PayoutProvider | null,
              account: tutor?.payout_account ?? null,
              name: tutor?.payout_name ?? null,
              bank: tutor?.payout_bank ?? null,
            }
            const payable = isPayable(destination)

            return (
              <Tr key={p.id}>
                <Td lead>
                  {tutor?.full_name ?? '—'}
                  {tutor?.phone && <span className="ml-2 text-xs text-neutral-500">{tutor.phone}</span>}
                </Td>
                <Td label="Paid into">
                  {payable ? (
                    <span className="text-neutral-500">
                      {destinationLabel(destination.provider, destination.bank)}{' '}
                      {/* In full, and select-all: this is the screen the transfer
                          is made from, and a number you cannot copy is a number
                          you retype by hand into a banking app. */}
                      <span className="select-all font-mono text-neutral-900">{destination.account}</span>
                      <span className="block text-neutral-500">{destination.name}</span>
                    </span>
                  ) : (
                    <span className="block max-w-xs text-amber-800">
                      <span className="font-semibold">Ask for the account.</span> They can tap Payment details in the bot, or tell you and you save it on their page.
                    </span>
                  )}
                </Td>
                <Td label="Invoice" className="font-mono text-xs text-neutral-600">
                  {inv?.reference} · {inv?.period}
                </Td>
                <Td align="right" label="Collected" className="text-neutral-600">{formatEtb(Number(p.gross_cents))}</Td>
                <Td align="right" label="Your cut" className="text-green-800">{formatEtb(Number(p.commission_cents))}</Td>
                <Td align="right" label="To pay" className="font-bold">{formatEtb(Number(p.net_cents))}</Td>
                <Td align="right">
                  {p.status === 'paid' ? (
                    <Badge tone="green">paid{p.txn_ref && ` · ${p.txn_ref}`}</Badge>
                  ) : !payable ? (
                    <Link href={`/dashboard/people/${p.candidate_id}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                      Open {tutor?.full_name?.split(' ')[0] ?? 'the tutor'}&rsquo;s page
                    </Link>
                  ) : (
                    <ActionForm action={settlePayout} fields={{ payoutId: p.id }} keep about={`${formatEtb(Number(p.net_cents))} ETB`} className="flex items-center gap-2 pt-1 lg:justify-end lg:pt-0">
                      <input
                        name="txnRef"
                        aria-label="Transfer reference"
                        placeholder="Transfer no."
                        className={`${inputClass} lg:!w-28`}
                      />
                      <Button
                        variant="primary" size="sm" pendingLabel="Saving…" className="shrink-0 whitespace-nowrap"
                        confirm={`Did you send ${formatEtb(Number(p.net_cents))} ETB to ${tutor?.full_name ?? 'this tutor'}, ${destinationLabel(destination.provider, destination.bank)} ${destination.account}?\n\n${tutor?.chat_id ? `${tutor.full_name ?? 'The tutor'} is told on Telegram now that the money was sent. This cannot be unsent.` : 'They are not on Telegram, so tell them yourself.'}`}
                      >
                        Mark paid
                      </Button>
                    </ActionForm>
                  )}
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>

      {/* The books. Every birr collected is either yours or a tutor's. */}
      <dl className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-neutral-100 pt-3 text-sm">
        <div className="flex gap-2">
          <dt className="text-neutral-500">Collected</dt>
          <dd className="font-semibold tabular-nums">{formatEtb(books.grossCents)} ETB</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-neutral-500">Yours</dt>
          <dd className="font-semibold tabular-nums text-green-800">{formatEtb(books.commissionCents)} ETB</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-neutral-500">Tutors&rsquo;</dt>
          <dd className="font-semibold tabular-nums">{formatEtb(books.netCents)} ETB</dd>
        </div>
        <div className="ml-auto text-xs">
          {reconciles(books) ? (
            <span className="text-green-700">balances ✓</span>
          ) : (
            <span className="font-semibold text-red-700">DOES NOT BALANCE — do not pay anyone</span>
          )}
        </div>
      </dl>
    </div>
  )
}
