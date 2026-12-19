/**
 * One month of the agency's own money. PURE, in integer cents.
 *
 * Counted when money moved, not when it was billed: an invoice for December
 * paid in January is January's income.
 */

export type MonthSummary = {
  period: string
  /** The agency's share of invoices paid this month. */
  commissionCents: number
  invoicesPaid: number
  /** One-off pre-payments tutors paid this month. Also the agency's, kept apart from commission. */
  prepaymentCents: number
  /** Paid to flyer workers this month. */
  flyerPayCents: number
  /** Commission on this month's invoices that nobody has paid yet. */
  unpaidCommissionCents: number
  /** Leads that became families, and leads that did not. */
  familiesWon: number
  familiesLost: number
  /** Placements whose last day fell in this month. */
  placementsEnded: number
}

/** The instants a month starts and ends in Addis Ababa, UTC+3. `to` is the first instant after it. */
export function monthBounds(year: number, month1to12: number): { from: string; to: string } {
  const at = (m: number) => new Date(Date.UTC(year, m, 1) - 3 * 3_600_000).toISOString()
  return { from: at(month1to12 - 1), to: at(month1to12) }
}

export function sumCents(rows: readonly (number | string)[]): number {
  return rows.reduce<number>((total, value) => {
    const cents = Number(value)
    if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(`not whole cents: ${value}`)
    return total + cents
  }, 0)
}
