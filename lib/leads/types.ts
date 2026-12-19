import type { Option } from '@/lib/candidates/options'

export type LeadStatus = 'new' | 'call_back' | 'won' | 'lost'
export type LeadSource = 'flyer' | 'website' | 'referral' | 'telegram' | 'other'

export const LEAD_SOURCES = [
  { value: 'flyer', label: 'Flyer' },
  { value: 'website', label: 'Website' },
  { value: 'referral', label: 'Referral' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'other', label: 'Other' },
] as const satisfies readonly Option[]

export const LEAD_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'call_back', label: 'Call back' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
] as const satisfies readonly Option[]

/** Suggestions for the lost-reason field. Any short text is accepted. */
export const LOST_REASONS = [
  'Too expensive', 'Found another tutor', 'Only asking', 'No answer', 'Outside our area',
] as const

export type BudgetPeriod = 'per_hour' | 'per_session' | 'per_month'

export type Lead = {
  id: number
  parentName: string | null
  phone: string
  area: string | null
  grade: string | null
  subject: string | null
  daysPerWeek: number | null
  hoursPerDay: number | null
  /** What the family will pay, per `budgetPeriod`. */
  budgetCents: number | null
  budgetPeriod: BudgetPeriod
  source: LeadSource
  schoolId: number | null
  schoolName: string | null
  campaignId: number | null
  campaignName: string | null
  status: LeadStatus
  callBackOn: string | null
  /** The day to call back has come. */
  callDue: boolean
  lostReason: string | null
  notes: string | null
  clientId: number | null
  jobPostId: number | null
  createdAt: string
  /** What leadToJob would refuse for, in words. Empty means it can be made a job. */
  missingForJob: string[]
}

export type Leads = {
  /** Calls due first, then new, then later call backs, then won and lost. */
  leads: Lead[]
  counts: Record<LeadStatus, number>
}

/** A parent already on the books under the number being typed. */
export type KnownParent = {
  clientId: number
  name: string
  phone: string | null
  area: string | null
  onTelegram: boolean
  /** Newest first. */
  jobs: { id: number; label: string; status: string }[]
}
