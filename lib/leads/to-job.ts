import { normalizePhone } from '@/lib/candidates/phone'
import { parseJobFields, type JobFormValues } from '@/lib/jobs/fields'
import { fromCents } from '@/lib/money/commission'
import type { BudgetPeriod } from './types'

/** A lead as a job. PURE. */

export type LeadFacts = {
  parentName: string | null
  area: string | null
  grade: string | null
  subject: string | null
  daysPerWeek: number | null
  hoursPerDay: number | null
  budgetCents: number | null
  budgetPeriod: BudgetPeriod
}

/** What a job cannot be written without, in the words on the lead form. */
export function missingForJob(lead: LeadFacts): string[] {
  const missing: string[] = []
  if (!lead.parentName?.trim()) missing.push("parent's name")
  if (!lead.grade?.trim()) missing.push('grade')
  if (!lead.subject?.trim()) missing.push('subject')
  if (!lead.area?.trim()) missing.push('area')
  if (!lead.daysPerWeek) missing.push('days per week')
  if (!lead.budgetCents) missing.push('pay')
  // Hours × the rate is the bill, so an hourly job cannot be made without them.
  else if (lead.budgetPeriod === 'per_hour' && !lead.hoursPerDay) missing.push('hours per day')
  return missing
}

export type LeadJob =
  | { ok: true; clientName: string; values: JobFormValues }
  | { ok: false; error: string }

/**
 * The lead's notes are deliberately not carried over. They are what a parent
 * said on the phone, and a job's notes are printed in a public channel.
 */
export function leadToJobFields(lead: LeadFacts, commissionPercent: number): LeadJob {
  const missing = missingForJob(lead)
  if (missing.length > 0) {
    return { ok: false, error: `Add the ${list(missing)} first, then make the job.` }
  }

  const parsed = parseJobFields({
    subject: lead.subject,
    grade: lead.grade,
    area: lead.area,
    daysPerWeek: lead.daysPerWeek,
    rateAmount: fromCents(lead.budgetCents!),
    ratePeriod: lead.budgetPeriod,
    hoursPerSession: lead.hoursPerDay,
    commissionPercent,
  })
  if (!parsed.ok) return { ok: false, error: Object.values(parsed.errors).join(' ') }

  return { ok: true, clientName: lead.parentName!.trim(), values: parsed.values }
}

function list(items: string[]): string {
  if (items.length === 1) return items[0]
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** More than this for one hour is a monthly figure with the wrong button. */
export const MOST_PER_HOUR_ETB = 3000

/**
 * A parent may ring from a landline, which a tutor never does, so 011 numbers
 * are accepted here as well as mobiles. Null when it cannot be dialled.
 */
export function leadPhone(input: string): string | null {
  const mobile = normalizePhone(input)
  if (mobile.ok) return mobile.e164
  const digits = input.replace(/\D/g, '').replace(/^(00)?251/, '').replace(/^0/, '')
  return /^[1-5]\d{8}$/.test(digits) ? `+251${digits}` : null
}

/**
 * One number however it was written: 0911…, +251 911…, 00251911… Null when it
 * is not a whole number, so two blanks never match. The database has the same
 * rule as phone_key() in migration 0023.
 */
export function phoneKey(input: string | null): string | null {
  const digits = (input ?? '').replace(/\D/g, '').replace(/^(00)?251/, '').replace(/^0/, '')
  return /^[1-9]\d{8}$/.test(digits) ? digits : null
}
