import { describe, expect, it } from 'vitest'
import { flyerCostCents, workerPay, type FlyerPayRow } from '@/lib/money/flyers'

const row = (status: string, payCents: number, paidAt: string | null = null): FlyerPayRow => ({ status, payCents, paidAt })

describe('what a flyer worker is owed', () => {
  it('owes approved work only, to the cent', () => {
    const pay = workerPay([
      row('approved', 15_033), row('approved', 15_033), row('approved', 15_034),
      row('approved', 20_000, '2026-12-01T00:00:00Z'),
      row('submitted', 9_999),
      row('planned', 5_000), row('sent', 5_000), row('rejected', 5_000), row('cancelled', 5_000),
    ])
    expect(pay).toEqual({
      owedCents: 45_100, owedSchools: 3,
      paidCents: 20_000, paidSchools: 1,
      inReviewCents: 9_999, inReviewSchools: 1,
    })
  })

  it('owes nothing for no work, and nothing twice once paid', () => {
    expect(workerPay([]).owedCents).toBe(0)
    expect(workerPay([row('approved', 15_000, '2026-12-01')]).owedCents).toBe(0)
  })

  it('refuses a figure that is not whole cents', () => {
    for (const bad of [150.5, -1, NaN]) expect(() => workerPay([row('approved', bad)])).toThrow()
  })

  it('costs a campaign the same before and after the worker is paid', () => {
    expect(flyerCostCents([row('approved', 15_000), row('sent', 9_000)])).toBe(15_000)
    expect(flyerCostCents([row('approved', 15_000, '2026-12-01'), row('sent', 9_000)])).toBe(15_000)
  })
})
