import { queueInvoice } from '@/app/(dash)/dashboard/money/actions'
import { dayLabel } from '@/components/day'
import { ActionForm } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import type { Size, Variant } from '@/components/ui/styles'
import { formatEtb } from '@/lib/money/commission'
import { supabaseAdmin } from '@/lib/supabase/admin'

export type QueueFacts = {
  id: number; reference: string; gross_cents: number | string; due_on: string; status: string; part_month: boolean | null
  clients: { full_name: string; telegram_id: number | null } | null
}

/** On Telegram the bill leaves at once; otherwise it waits for him. The question says which. */
export function QueueForm({ invoice: i, chase, variant, size }: {
  invoice: QueueFacts; chase: boolean; variant: Variant; size: Size
}) {
  const name = i.clients?.full_name ?? 'the parent'
  const question = [
    `${chase ? 'Remind' : 'Bill'} ${name}: ${formatEtb(Number(i.gross_cents))} ETB, ${i.reference}, due ${dayLabel(i.due_on)}?`,
    i.part_month && !chase ? 'This is a part month. Check the amount first.' : null,
    i.clients?.telegram_id
      ? `${name} is on Telegram, so it is sent now and cannot be unsent.`
      : 'It goes to Messages to send on Today. Nothing is sent until you send it.',
  ].filter(Boolean).join('\n\n')

  return (
    <ActionForm action={queueInvoice} fields={{ invoiceId: i.id, chase: chase ? 1 : 0 }} keep about={`${i.reference}, ${name}`}>
      <Button variant={variant} size={size} pendingLabel="Queueing…" confirm={question}>
        {chase ? 'Queue chase' : i.status === 'draft' ? 'Queue invoice' : 'Queue again'}
      </Button>
    </ActionForm>
  )
}

/** The same, where only the invoice's id is at hand. */
export async function QueueInvoiceButton({ invoiceId, ...rest }: {
  invoiceId: number; chase: boolean; variant: Variant; size: Size
}) {
  const { data } = await supabaseAdmin()
    .from('invoices')
    .select('id, reference, gross_cents, due_on, status, part_month, clients(full_name, telegram_id)')
    .eq('id', invoiceId).single<QueueFacts>().throwOnError()
  return <QueueForm invoice={data} {...rest} />
}
