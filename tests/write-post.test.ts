import { describe, expect, it } from 'vitest'
import { writePostTemplate } from '@/lib/ai/providers/template'
import type { JobFields } from '@/lib/ai/types'

const base: JobFields = {
  subject: 'Mathematics',
  grade: 'Grade 9',
  area: 'Bole, Addis Ababa',
  daysPerWeek: 3,
  hoursPerSession: 2,
  rateAmount: 4500,
  ratePeriod: 'per_month',
  genderPref: 'any',
  startsOn: '2026-09-15',
  notes: null,
  commissionPercent: 0,
}

describe('template post writer', () => {
  it('carries every answered field into the post', () => {
    const { body, generatedBy } = writePostTemplate(base)
    expect(generatedBy).toBe('template')
    expect(body).toContain('Mathematics')
    expect(body).toContain('Grade 9')
    expect(body).toContain('Bole, Addis Ababa')
    expect(body).toContain('4,500')
    expect(body).toContain('15 September 2026')
  })

  it('is deterministic — same fields, same post', () => {
    expect(writePostTemplate(base)).toEqual(writePostTemplate(base))
  })

  it('omits lines for fields the operator left blank', () => {
    const { body } = writePostTemplate({ ...base, hoursPerSession: null, startsOn: null })
    expect(body).not.toContain('per day')
    for (const l of ['School:', 'Requirement:', 'Monthly total:', '| JOB']) expect(body).not.toContain(l)
    expect(body).not.toContain('Starts:')
    // and never leaves a hole where the line was
    expect(body).not.toMatch(/\n{3,}/)
  })

  it('states a gender preference only when there is one', () => {
    expect(writePostTemplate(base).body).not.toContain('Preference:')
    expect(writePostTemplate({ ...base, genderPref: 'female' }).body).toContain('Preference: Female tutors only')
    expect(writePostTemplate({ ...base, genderPref: 'male' }).body).toContain('Preference: Male tutors only')
  })

  it('renders every rate period', () => {
    expect(writePostTemplate({ ...base, ratePeriod: 'per_hour' }).body).toContain('ETB per hour')
    expect(writePostTemplate({ ...base, ratePeriod: 'per_session' }).body).toContain('ETB per session')
    expect(writePostTemplate({ ...base, ratePeriod: 'per_month' }).body).toContain('ETB per month')
  })

  it('groups thousands, and shows cents only when there are any', () => {
    expect(writePostTemplate({ ...base, rateAmount: 12000 }).body).toContain('12,000 ETB')
    expect(writePostTemplate({ ...base, rateAmount: 150.5 }).body).toContain('150.50 ETB')
  })

  it('says hour, not hours, for a one-hour session', () => {
    expect(writePostTemplate({ ...base, hoursPerSession: 1 }).body).toContain('1 hour per day\n')
    expect(writePostTemplate({ ...base, hoursPerSession: 2 }).body).toContain('2 hours per day')
  })

  it('advertises what the tutor receives, not what the parent pays', () => {
    // The operator enters the parent's rate; 20% of 4,500 is 900.
    const { body } = writePostTemplate({ ...base, rateAmount: 4500, commissionPercent: 20 })
    expect(body).toContain('3,600 ETB per month')
    expect(body).not.toContain('4,500')
  })

  it('shows the entered rate when there is no commission', () => {
    expect(writePostTemplate({ ...base, rateAmount: 4500, commissionPercent: 0 }).body)
      .toContain('4,500 ETB')
    expect(writePostTemplate({ ...base, rateAmount: 4500, commissionPercent: null }).body)
      .toContain('4,500 ETB')
  })

  it('includes the operator note when given', () => {
    const { body } = writePostTemplate({ ...base, notes: 'Exam preparation, evenings only.' })
    expect(body).toContain('Exam preparation, evenings only.')
  })

  it('ignores a start date it cannot read', () => {
    expect(writePostTemplate({ ...base, startsOn: 'not-a-date' }).body).not.toContain('Starts:')
  })

  it('says everything a tutor asks before applying', () => {
    const { body } = writePostTemplate({
      subject: 'All subjects', grade: 'Grade 1 and Grade 4', area: 'Megenagna',
      landmark: 'behind Bole Sub-City Office', school: 'International school',
      requirement: 'Teaching education background', genderPref: 'female',
      daysPerWeek: 3, hoursPerSession: 2, rateAmount: 400, ratePeriod: 'per_hour',
      notes: 'The students speak only English.', jobNumber: 6,
    })
    expect(body).toBe(`📣 JOB ALERT – MISALE TUTORS | JOB 6

🟢 Now hiring: Grade 1 and Grade 4, all subjects

📍 Location: Megenagna, behind Bole Sub-City Office
🏫 School: International school
🎓 Grade: Grade 1 and Grade 4
📚 Subjects: All subjects
✅ Requirement: Teaching education background
👤 Preference: Female tutors only
🗓 Schedule: 3 days per week, 2 hours per day
💰 Payment: 400 ETB per hour
📅 Monthly total: about 9,600 ETB (4 weeks)

The students speak only English.

📨 How to apply
Tap the button below to apply. Have photos of these ready:
• Degree or diploma certificate
• Grade 10 and Grade 12 exam results
• University transcript (if available)
• Teaching training certificate (if available)`)
  })

  it('totals the month from what the tutor receives', () => {
    const hourly = { ...base, rateAmount: 400, ratePeriod: 'per_hour' as const, commissionPercent: 20 }
    expect(writePostTemplate(hourly).body).toContain('about 7,680 ETB')
    expect(writePostTemplate({ ...hourly, ratePeriod: 'per_session' }).body).toContain('about 3,840 ETB')
    expect(writePostTemplate({ ...hourly, hoursPerSession: null }).body).not.toContain('Monthly total')
    expect(writePostTemplate({ ...hourly, ratePeriod: 'per_month' }).body).not.toContain('Monthly total')
  })

  // Most posts are for a grade, not a subject: "Now hiring: All subjects"
  // buries the thing a reader is scanning the channel for.
  describe('a post for every subject', () => {
    const everySubject = { ...base, subject: 'All subjects' }

    it('leads with the grade', () => {
      expect(writePostTemplate(everySubject).body).toContain('Now hiring: Grade 9, all subjects')
    })

    it('still leads with the subject when there is one', () => {
      const body = writePostTemplate({ ...base, subject: 'Mathematics' }).body
      expect(body).toContain('Now hiring: Mathematics, Grade 9')
      expect(body).toContain('Grade: Grade 9')
    })
  })
})
