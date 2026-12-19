/** The sums behind the charts on Today. PURE. */

/** "2026-12" and the `count - 1` months before it, oldest first. */
export function lastMonths(current: string, count: number): string[] {
  const [year, month] = current.split('-').map(Number)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(year, month - count + i, 1))
    return d.toISOString().slice(0, 7)
  })
}

export type MonthPoint = { period: string; cents: number }

/** A month with no money in it is zero, not missing. */
export function centsByMonth(rows: { period: string; cents: number }[], months: string[]): MonthPoint[] {
  const sums = new Map(months.map((m) => [m, 0]))
  for (const r of rows) {
    if (sums.has(r.period)) sums.set(r.period, sums.get(r.period)! + r.cents)
  }
  return months.map((period) => ({ period, cents: sums.get(period)! }))
}

export type Slice = { label: string; count: number }

/** The four places a job can be, in the words the Jobs page uses. Always all four, in this order. */
export function jobsByStage(statuses: string[]): Slice[] {
  const count = (...wanted: string[]) => statuses.filter((s) => wanted.includes(s)).length
  return [
    { label: 'Tutor assigned', count: count('closed_filled') },
    { label: 'Not posted yet', count: count('draft') },
    { label: 'Live', count: count('open') },
    { label: 'Cancelled or expired', count: count('closed_cancelled', 'expired') },
  ]
}

/** The biggest areas, and how many tutors never said where they live. */
export function topAreas(areas: (string | null)[], take = 5): { top: Slice[]; known: number; unknown: number } {
  const counts = new Map<string, number>()
  for (const raw of areas) {
    const area = raw?.trim()
    if (area) counts.set(area, (counts.get(area) ?? 0) + 1)
  }
  const known = [...counts.values()].reduce((a, b) => a + b, 0)
  const top = [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, take)
  return { top, known, unknown: areas.length - known }
}

/** A round number at or above the biggest value, that splits into four round steps. */
export function axisTop(max: number): number {
  if (max <= 0) return 4
  const step = max / 4
  const size = 10 ** Math.floor(Math.log10(step))
  const nice = [1, 2, 2.5, 5, 10].find((n) => n * size >= step - 1e-9)!
  return Math.max(4, nice * size * 4)
}
