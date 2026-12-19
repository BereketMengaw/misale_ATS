import { describe, expect, it } from 'vitest'
import { leadPhone, leadToJobFields, missingForJob, type LeadFacts } from '@/lib/leads/to-job'
import { addDays, addisToday, daysLate, isDay, weekStartOf } from '@/lib/plan/week'

const lead: LeadFacts = {
  parentName: ' Almaz ', area: 'Bole', grade: 'Grade 5', subject: 'All subjects', daysPerWeek: 3,
  hoursPerDay: null, budgetCents: 450_050, budgetPeriod: 'per_month',
}

describe('a lead becoming a job', () => {
  it('carries every answer across, the budget as a monthly rate', () => {
    const job = leadToJobFields(lead, 25)
    expect(job).toMatchObject({
      ok: true,
      clientName: 'Almaz',
      values: {
        subject: 'All subjects', grade: 'Grade 5', area: 'Bole', daysPerWeek: 3,
        rateAmount: 4500.5, ratePeriod: 'per_month', genderPref: 'any', commissionPercent: 25,
      },
    })
  })

  it('carries an hourly rate with its hours, and asks for them when they are missing', () => {
    const hourly: LeadFacts = { ...lead, budgetCents: 40_000, budgetPeriod: 'per_hour', hoursPerDay: 2 }
    expect(leadToJobFields(hourly, 20)).toMatchObject({
      ok: true, values: { rateAmount: 400, ratePeriod: 'per_hour', hoursPerSession: 2 },
    })
    expect(missingForJob({ ...hourly, hoursPerDay: null })).toEqual(['hours per day'])
  })

  it('never puts private call notes in the public post', () => {
    const job = leadToJobFields({ ...lead, notes: 'House 12, divorced' } as LeadFacts, 20)
    expect(JSON.stringify(job)).not.toContain('House 12')
  })

  it('names everything that is missing', () => {
    const empty: LeadFacts = { parentName: null, area: ' ', grade: null, subject: null, daysPerWeek: null, hoursPerDay: null, budgetCents: null, budgetPeriod: 'per_month' }
    expect(missingForJob(empty)).toEqual(["parent's name", 'grade', 'subject', 'area', 'days per week', 'pay'])
    expect(leadToJobFields({ ...lead, grade: null, budgetCents: null }, 20)).toEqual({
      ok: false, error: 'Add the grade and pay first, then make the job.',
    })
    expect(missingForJob(lead)).toEqual([])
  })

  it('takes a mobile or an Addis landline', () => {
    expect(leadPhone('0911 23 45 67')).toBe('+251911234567')
    expect(leadPhone('011 662 1234')).toBe('+251116621234')
    expect(leadPhone('+251 11 662 1234')).toBe('+251116621234')
    for (const bad of ['', '123', 'call me', '+1 202 555 0100']) expect(leadPhone(bad), bad).toBeNull()
  })
})

describe('days', () => {
  it('is already tomorrow in Addis after nine in the evening UTC', () => {
    expect(addisToday(new Date('2026-12-19T20:59:59Z'))).toBe('2026-12-19')
    expect(addisToday(new Date('2026-12-19T21:00:00Z'))).toBe('2026-12-20')
  })
  it('refuses a day that does not exist', () => {
    expect(isDay('2026-02-28')).toBe(true)
    for (const bad of ['2026-02-31', '2026-13-01', '19/12/2026', '']) expect(isDay(bad), bad).toBe(false)
  })
  it('starts the week on Monday, across a year end', () => {
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14')
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21')
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28')
    expect(addDays('2026-12-28', 6)).toBe('2027-01-03')
    expect(daysLate('2026-12-30', '2027-01-02')).toBe(3)
  })
})
