/**
 * What flyer workers are owed. PURE, in integer cents, and asserted to the cent.
 *
 * Pay is fixed per school when the school is assigned. It is earned when the
 * operator approves the photo, and owed until it is marked paid.
 */

export type FlyerPayRow = {
  status: string
  payCents: number
  paidAt: string | null
}

export type WorkerPay = {
  /** Approved and not paid yet. This is the figure to send. */
  owedCents: number
  owedSchools: number
  paidCents: number
  paidSchools: number
  /** A photo is in and nobody has looked at it. Not owed yet. */
  inReviewCents: number
  inReviewSchools: number
}

function cents(row: FlyerPayRow): number {
  if (!Number.isSafeInteger(row.payCents) || row.payCents < 0) {
    throw new Error(`pay must be whole cents, got ${row.payCents}`)
  }
  return row.payCents
}

export function workerPay(rows: readonly FlyerPayRow[]): WorkerPay {
  const pay: WorkerPay = {
    owedCents: 0, owedSchools: 0, paidCents: 0, paidSchools: 0, inReviewCents: 0, inReviewSchools: 0,
  }
  for (const row of rows) {
    const c = cents(row)
    if (row.status === 'submitted') {
      pay.inReviewCents += c
      pay.inReviewSchools += 1
    } else if (row.status === 'approved' && row.paidAt) {
      pay.paidCents += c
      pay.paidSchools += 1
    } else if (row.status === 'approved') {
      pay.owedCents += c
      pay.owedSchools += 1
    }
  }
  return pay
}

/** What the flyers have cost so far: approved work, whether or not it is paid yet. */
export function flyerCostCents(rows: readonly FlyerPayRow[]): number {
  const pay = workerPay(rows)
  return pay.owedCents + pay.paidCents
}
