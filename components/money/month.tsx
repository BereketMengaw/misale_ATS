import { loadMonth } from '@/lib/month/service'
import { costLabel } from '@/lib/marketing/results'
import { Stat } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/styles'

/** How one month went. Counted when the money moved, not when it was billed. */
export async function MonthView({ month }: { month: string }) {
  const m = await loadMonth(month)
  const earned = m.commissionCents + m.prepaymentCents
  const left = earned - m.flyerPayCents
  const name = new Date(`${m.period}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  return (
    <div className="space-y-4">
      <form className="flex max-w-sm gap-2">
        <input type="hidden" name="tab" value="month" />
        <input type="month" name="month" aria-label="Month" defaultValue={m.period} className={inputClass} />
        <Button variant="secondary">Show</Button>
      </form>
      <h2 className="font-display text-2xl font-bold">{name}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Commission earned" value={costLabel(m.commissionCents)} tone="good" sub={`${m.invoicesPaid} invoice${m.invoicesPaid === 1 ? '' : 's'} paid`} />
        <Stat label="Tutor pre-payments" value={costLabel(m.prepaymentCents)} tone="good" />
        <Stat label="Paid to flyer workers" value={costLabel(m.flyerPayCents)} />
        <Stat label="Left after flyers" value={left < 0 ? `−${costLabel(-left)}` : costLabel(left)} sub="Printing is not counted" />
        <Stat label="Families won" value={String(m.familiesWon)} />
        <Stat label="Families lost" value={String(m.familiesLost)} sub="Calls that came to nothing" />
        <Stat label="Placements ended" value={String(m.placementsEnded)} />
        <Stat label="Commission not paid yet" value={costLabel(m.unpaidCommissionCents)} sub="On this month's invoices" tone={m.unpaidCommissionCents > 0 ? 'warn' : undefined} />
      </div>
    </div>
  )
}
