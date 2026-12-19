import { describe, expect, it } from 'vitest'
import { costLabel, costPer, resultOf, resultsByCampaign, resultsBySchool, type CostRow } from '@/lib/marketing/results'
import { mapUrl } from '@/lib/marketing/maps'
import { parseSeed, schoolKey, seedUpdate } from '@/lib/marketing/seed'

const cost = (schoolId: number, campaignId: number, payCents: number, status = 'approved'): CostRow =>
  ({ schoolId, campaignId, payCents, status, paidAt: null })
const lead = (schoolId: number | null, campaignId: number | null, status = 'new') => ({ schoolId, campaignId, status })

describe('cost per lead and per family', () => {
  it('rounds to the cent', () => {
    expect(resultOf([cost(1, 1, 10_000)], [lead(1, 1), lead(1, 1), lead(1, 1, 'won')])).toEqual({
      costCents: 10_000, leads: 3, won: 1, costPerLeadCents: 3_333, costPerWonCents: 10_000,
    })
  })

  it('shows a dash for no leads, never Infinity', () => {
    const r = resultOf([cost(1, 1, 10_000)], [])
    expect(r.costPerLeadCents).toBeNull()
    expect(r.costPerWonCents).toBeNull()
    expect(costLabel(r.costPerLeadCents)).toBe('—')
    expect(costPer(0, 0)).toBeNull()
  })

  it('shows a free lead as 0, which is not the same as none', () => {
    expect(costLabel(costPer(0, 2))).toBe('0 ETB')
    expect(costLabel(15_050)).toBe('150.50 ETB')
  })

  it('splits by school and by campaign', () => {
    const costs = [cost(1, 1, 10_000), cost(1, 2, 20_000), cost(2, 1, 5_000), cost(2, 2, 7_000, 'sent')]
    const leads = [lead(1, 1, 'won'), lead(1, 2), lead(2, null), lead(null, 1, 'lost'), lead(null, null)]

    const schools = resultsBySchool(costs, leads)
    expect(schools.get(1)).toMatchObject({ costCents: 30_000, leads: 2, won: 1, costPerLeadCents: 15_000 })
    expect(schools.get(2)).toMatchObject({ costCents: 5_000, leads: 1, won: 0, costPerWonCents: null })
    expect(schools.size).toBe(2)

    const campaigns = resultsByCampaign(costs, leads)
    expect(campaigns.get(1)).toMatchObject({ costCents: 15_000, leads: 2, won: 1 })
    expect(campaigns.get(2)).toMatchObject({ costCents: 20_000, leads: 1 })
  })
})

describe('the map link', () => {
  const at = { name: 'Saint & Sons', area: 'CMC', sub_city: 'Yeka', lat: null, lng: null }
  it('uses the pin, including one on the equator', () => {
    expect(mapUrl({ ...at, lat: 0, lng: 38.8 })).toContain('query=0%2C38.8')
  })
  it('searches by name without one', () => {
    expect(mapUrl(at)).toContain('Saint%20%26%20Sons%2C%20CMC%2C%20Yeka%2C%20Addis%20Ababa')
  })
})

describe('the school list', () => {
  const school = { name: ' Abc School ', sub_city: 'Bole', levels: ['KG', '1-8'], phone: '', priority: 1, notes: 'x', active: false }

  it('tidies a row and never reads the operator’s own fields', () => {
    const [s] = parseSeed([school])
    expect(s).toMatchObject({ name: 'Abc School', levels: 'KG, 1-8', phone: null, fee_band: 'unknown' })
    expect(s).not.toHaveProperty('notes')
    expect(s).not.toHaveProperty('active')
  })

  it('does not erase with a blank when run again', () => {
    const update = seedUpdate(parseSeed([school])[0])
    expect(update).not.toHaveProperty('phone')
    expect(update).not.toHaveProperty('fee_band')
    expect(update).toHaveProperty('levels', 'KG, 1-8')
  })

  it('names the row it refuses', () => {
    expect(() => parseSeed([{ ...school, priority: 9 }])).toThrow(/School 1 .*priority/)
    expect(() => parseSeed([school, { ...school, name: 'ABC school' }])).toThrow(/twice/)
    expect(() => parseSeed({})).toThrow()
  })

  it('matches the way the unique index does', () => {
    expect(schoolKey({ name: 'ABC', sub_city: null })).toBe(schoolKey({ name: 'abc', sub_city: '' }))
    expect(schoolKey({ name: 'ABC', sub_city: 'Bole' })).not.toBe(schoolKey({ name: 'ABC', sub_city: 'Yeka' }))
  })
})
