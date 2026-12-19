import { describe, expect, it } from 'vitest'
import { axisTop, centsByMonth, jobsByStage, lastMonths, topAreas } from '@/lib/dashboard/charts'

describe('the sums behind the charts', () => {
  it('counts months back across a new year', () => {
    expect(lastMonths('2026-02', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
    expect(lastMonths('2026-12', 12)[0]).toBe('2026-01')
  })
  it('keeps empty months and leaves out older ones', () => {
    const rows = [{ period: '2026-01', cents: 100 }, { period: '2026-01', cents: 50 }, { period: '2020-01', cents: 9 }]
    expect(centsByMonth(rows, ['2026-01', '2026-02'])).toEqual([{ period: '2026-01', cents: 150 }, { period: '2026-02', cents: 0 }])
  })
  it('puts every job status in exactly one stage', () => {
    const all = ['draft', 'open', 'closed_filled', 'closed_cancelled', 'expired']
    expect(jobsByStage(all).reduce((t, s) => t + s.count, 0)).toBe(all.length)
  })
  it('ranks areas and counts the tutors who gave none', () => {
    expect(topAreas(['Bole', 'Yeka', 'Bole', null, ' '], 1)).toEqual({ top: [{ label: 'Bole', count: 2 }], known: 3, unknown: 2 })
  })
  it('gives an axis that holds the biggest value', () => {
    for (const n of [1, 7, 99, 1234, 60150, 999999]) expect(axisTop(n)).toBeGreaterThanOrEqual(n)
    expect(axisTop(0)).toBe(4)
    expect(axisTop(1500)).toBe(2000)
  })
})
