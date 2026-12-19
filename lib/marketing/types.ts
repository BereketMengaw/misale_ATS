import type { WorkerPay } from '@/lib/money/flyers'
import type { Result } from './results'

/** What the marketing loaders return. Types only, so a client component may import them. */

export type FeeBand = 'premium' | 'high' | 'mid' | 'unknown'
export type AssignmentStatus = 'planned' | 'sent' | 'submitted' | 'approved' | 'rejected' | 'cancelled'

export type School = {
  id: number
  name: string
  subCity: string | null
  area: string | null
  levels: string | null
  curriculum: string | null
  feeBand: FeeBand
  feeNote: string | null
  phone: string | null
  website: string | null
  lat: number | null
  lng: number | null
  priority: number
  priorityReason: string | null
  sourceUrl: string | null
  confidence: string | null
  notes: string | null
  active: boolean
  /** Always openable: the pin when we have one, a search for the name when we do not. */
  mapUrl: string
}

export type SchoolFilters = {
  /** Matches name, area or sub-city. */
  q?: string
  subCity?: string
  feeBand?: FeeBand
  priority?: number
  /** Defaults to active schools only. */
  includeInactive?: boolean
  /** Leaves out schools already assigned in this campaign. For the assign form. */
  freeInCampaign?: number
}

export type Worker = {
  id: number
  fullName: string
  phone: string | null
  active: boolean
  /** Has tapped the link, so the bot can reach them. */
  linked: boolean
  /** Null once linked, or when Telegram could not be asked for the bot's name. */
  inviteLink: string | null
  pay: WorkerPay
}

export type Campaign = {
  id: number
  name: string
  startsOn: string
  endsOn: string | null
  flyersPerSchool: number
  payPerSchoolCents: number
  status: 'active' | 'finished'
  counts: Record<AssignmentStatus, number>
  result: Result
}

export type Assignment = {
  id: number
  campaignId: number
  campaignName: string
  schoolId: number
  schoolName: string
  schoolArea: string | null
  schoolSubCity: string | null
  mapUrl: string
  /** For the QR code on this school's flyers. */
  flyerLink: string
  workerId: number
  workerName: string
  flyersPlanned: number
  plannedOn: string
  payCents: number
  status: AssignmentStatus
  sentAt: string | null
  submittedAt: string | null
  /** Signed, and dead after ten minutes. Never store it. */
  photoUrl: string | null
  /** The worded reason, ready to show. */
  rejectReason: string | null
  reviewedAt: string | null
  paidAt: string | null
  paidRef: string | null
}

export type SchoolResult = Result & { schoolId: number; schoolName: string; subCity: string | null }

export type Marketing = {
  campaigns: Campaign[]
  workers: Worker[]
  /** Photos waiting for approve or reject, oldest first, across every campaign. */
  toReview: Assignment[]
  /** Only schools that have cost something or brought a lead; most leads first. */
  schoolResults: SchoolResult[]
}

export type CampaignDetail = {
  campaign: Campaign
  assignments: Assignment[]
  /** Schools planned and not sent yet, per worker: one Send work button each. */
  unsent: { workerId: number; workerName: string; linked: boolean; schools: number }[]
}
