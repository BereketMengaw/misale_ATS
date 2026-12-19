import { DAY_INDEX, type Schedule } from '@/lib/placements/schedule'
import { splitCents, toCents, type Split } from './commission'

/**
 * What a parent owes for one month. PURE — see CLAUDE.md.
 *
 * Billing is monthly. A placement paid per month is billed its rate flat; one
 * paid per hour or per session is billed for the lessons that the AGREED
 * SCHEDULE actually places in that month, counted from the calendar rather
 * than estimated at 4.33 weeks. September and February are not the same month.
 */

export type BillablePlacement = {
  rateAmountEtb: number
  ratePeriod: 'per_hour' | 'per_session' | 'per_month'
  commissionPercent: number
  schedule: Schedule | null
}

/** The days of a month that lessons ran, first and last included. YYYY-MM-DD. */
export type LessonDays = { from: string; to: string }

/** How many times each scheduled weekday falls in a given month, or in part of it. */
export function lessonsInMonth(
  schedule: Schedule | null, year: number, month1to12: number, part: LessonDays | null = null,
): number {
  if (!schedule?.days?.length) return 0

  const wanted = new Set(schedule.days.map((d) => DAY_INDEX[d]).filter((n) => n !== undefined))
  if (wanted.size === 0) return 0

  const daysInMonth = new Date(Date.UTC(year, month1to12, 0)).getUTCDate()
  let count = 0
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${periodKey(year, month1to12)}-${String(day).padStart(2, '0')}`
    if (part && (date < part.from || date > part.to)) continue
    if (wanted.has(new Date(Date.UTC(year, month1to12 - 1, day)).getUTCDay())) count++
  }
  return count
}

export type InvoiceLine = {
  description: string
  lessons: number
  hours: number
  grossCents: number
}

/**
 * A part month is charged by the lesson, which is the owner's rule: a monthly
 * rate × the lessons in those days ÷ the lessons in the whole month. With no
 * schedule there is nothing to count, so a monthly rate stays whole.
 */
export function monthlyLine(
  p: BillablePlacement,
  year: number,
  month1to12: number,
  part: LessonDays | null = null,
): InvoiceLine {
  const whole = lessonsInMonth(p.schedule, year, month1to12)
  const lessons = part ? lessonsInMonth(p.schedule, year, month1to12, part) : whole

  if (p.ratePeriod === 'per_month') {
    if (part && whole > 0 && lessons < whole) {
      return {
        description: `${lessons} of ${whole} lessons`,
        lessons,
        hours: 0,
        grossCents: Math.round((toCents(p.rateAmountEtb) * lessons) / whole),
      }
    }
    return {
      description: 'Monthly fee',
      lessons: whole,
      hours: 0,
      grossCents: toCents(p.rateAmountEtb),
    }
  }

  const hoursEach = p.schedule?.hours ?? 0

  if (p.ratePeriod === 'per_session') {
    return {
      description: `${lessons} lessons`,
      lessons,
      hours: lessons * hoursEach,
      grossCents: toCents(p.rateAmountEtb * lessons),
    }
  }

  const hours = lessons * hoursEach
  return {
    description: `${hours} hours`,
    lessons,
    hours,
    grossCents: toCents(p.rateAmountEtb * hours),
  }
}

export type MonthlyInvoice = InvoiceLine & { split: Split; period: string }

export function buildMonthlyInvoice(
  p: BillablePlacement,
  year: number,
  month1to12: number,
  part: LessonDays | null = null,
): MonthlyInvoice {
  const line = monthlyLine(p, year, month1to12, part)
  return {
    ...line,
    split: splitCents(line.grossCents, p.commissionPercent),
    period: periodKey(year, month1to12),
  }
}

/** "2026-09" — the month an invoice covers, and the half of its uniqueness key. */
export function periodKey(year: number, month1to12: number): string {
  return `${year}-${String(month1to12).padStart(2, '0')}`
}

export function parsePeriod(period: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(period)
  if (!m) return null
  const month = Number(m[2])
  return month >= 1 && month <= 12 ? { year: Number(m[1]), month } : null
}

export type PlacementDates = {
  status: string
  /** When lessons were agreed to start, if anybody wrote it down. */
  startsOn: string | null
  /** The day of the hire. Stands in for a missing start date. */
  hiredOn: string
  endsOn: string | null
}

export type BillingDecision =
  /**
   * `check` says why a person should look before the bill goes out. `part` is
   * the days to charge for, or null for the whole month.
   */
  | { bill: true; check: string | null; part: LessonDays | null }
  | { bill: false; reason: string }

/**
 * Whether a month is billed at all, from the dates alone. Days are YYYY-MM-DD.
 *
 * A month that lessons only partly cover is charged by the lesson, and marked:
 * the count comes from the agreed days, and only a person knows of one missed.
 */
export function billingDecision(p: PlacementDates, period: string): BillingDecision {
  const start = p.startsOn ?? p.hiredOn
  if (start.slice(0, 7) > period) {
    return {
      bill: false,
      reason: p.startsOn
        ? `lessons start on ${p.startsOn}`
        : `the tutor was hired later, on ${p.hiredOn}. If lessons began before, set the start date`,
    }
  }

  if (p.status === 'ended') {
    if (!p.endsOn) return { bill: false, reason: 'it ended and no last day was recorded' }
    if (p.endsOn.slice(0, 7) < period) return { bill: false, reason: `lessons ended on ${p.endsOn}` }
  } else if (p.status !== 'active') {
    return { bill: false, reason: 'lessons are not running' }
  }

  const last = lastDayOf(period)
  let from = `${period}-01`
  let to = last
  const checks: string[] = []
  if (start.slice(0, 7) === period && start.slice(8) !== '01') {
    from = start
    checks.push(
      p.startsOn
        ? `lessons started on ${p.startsOn}`
        : `the tutor was hired on ${p.hiredOn} and no start date is set`,
    )
  }
  if (p.endsOn?.slice(0, 7) === period && p.endsOn !== last) {
    to = p.endsOn
    checks.push(`lessons ${p.status === 'ended' ? 'ended' : 'were to end'} on ${p.endsOn}`)
  }
  if (p.status === 'active' && p.endsOn && p.endsOn.slice(0, 7) < period) {
    checks.push(`the agreed end was ${p.endsOn}, but it was never ended`)
  }
  // Dates the wrong way round are a typing mistake. Count nothing from them.
  const inPart = from <= to && (from !== `${period}-01` || to !== last)
  return {
    bill: true,
    check: checks.length > 0 ? checks.join(' and ') : null,
    part: inPart ? { from, to } : null,
  }
}

function lastDayOf(period: string): string {
  const [year, month] = period.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

/** Issued on a date, payable within N days. */
export function dueDate(issuedOn: Date, dueInDays: number): Date {
  const d = new Date(issuedOn)
  d.setUTCDate(d.getUTCDate() + dueInDays)
  return d
}

export function isOverdue(due: Date, paidAt: Date | null, now: Date): boolean {
  if (paidAt) return false
  return now.getTime() > due.getTime()
}
