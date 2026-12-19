import { flyerCostCents, type FlyerPayRow } from '@/lib/money/flyers'
import { formatEtb } from '@/lib/money/commission'

/**
 * Which flyers brought families in. PURE.
 *
 * Cost is what workers were paid or are owed. Printing is not recorded
 * anywhere, so it is not in these figures.
 */

export type CostRow = FlyerPayRow & { schoolId: number; campaignId: number }
export type LeadOutcome = { schoolId: number | null; campaignId: number | null; status: string }

export type Result = {
  costCents: number
  leads: number
  won: number
  /** Null when there were none to divide by. Show it with `costLabel`. */
  costPerLeadCents: number | null
  costPerWonCents: number | null
}

/** Rounded to the nearest cent, or null: no leads is not a cost of infinity. */
export function costPer(costCents: number, count: number): number | null {
  return count > 0 ? Math.round(costCents / count) : null
}

export function resultOf(costs: readonly CostRow[], leads: readonly LeadOutcome[]): Result {
  const costCents = flyerCostCents(costs)
  const won = leads.filter((l) => l.status === 'won').length
  return {
    costCents,
    leads: leads.length,
    won,
    costPerLeadCents: costPer(costCents, leads.length),
    costPerWonCents: costPer(costCents, won),
  }
}

function resultsBy(
  key: 'schoolId' | 'campaignId',
  costs: readonly CostRow[],
  leads: readonly LeadOutcome[],
): Map<number, Result> {
  const groups = new Map<number, { costs: CostRow[]; leads: LeadOutcome[] }>()
  const group = (id: number) => {
    let g = groups.get(id)
    if (!g) groups.set(id, (g = { costs: [], leads: [] }))
    return g
  }
  for (const c of costs) group(c[key]).costs.push(c)
  // A lead nobody could place belongs to no school, and is left out rather than
  // credited to one.
  for (const l of leads) {
    const id = l[key]
    if (id !== null) group(id).leads.push(l)
  }
  return new Map([...groups].map(([id, g]) => [id, resultOf(g.costs, g.leads)]))
}

export const resultsBySchool = (costs: readonly CostRow[], leads: readonly LeadOutcome[]) =>
  resultsBy('schoolId', costs, leads)

export const resultsByCampaign = (costs: readonly CostRow[], leads: readonly LeadOutcome[]) =>
  resultsBy('campaignId', costs, leads)

/** "150 ETB", or a dash when there is nothing to show. */
export function costLabel(cents: number | null): string {
  return cents === null ? '—' : `${formatEtb(cents)} ETB`
}
