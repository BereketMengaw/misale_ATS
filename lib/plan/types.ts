import type { AssignmentStatus } from '@/lib/marketing/types'
import type { Option } from '@/lib/candidates/options'

export type TaskKind = 'marketing' | 'leads' | 'hiring' | 'money' | 'other'

export const TASK_KINDS = [
  { value: 'marketing', label: 'Marketing' },
  { value: 'leads', label: 'Leads' },
  { value: 'hiring', label: 'Hiring' },
  { value: 'money', label: 'Money' },
  { value: 'other', label: 'Other' },
] as const satisfies readonly Option[]

export type Task = {
  id: number
  title: string
  dueOn: string
  kind: TaskKind
  done: boolean
  /** Not done, and the day has passed. */
  late: boolean
}

/** Read only: both come from their own pages, so nothing is typed twice. */
export type PlannedFlyers = {
  assignmentId: number; campaignId: number; schoolName: string; workerName: string
  status: AssignmentStatus
}
export type PlannedCall = { leadId: number; name: string | null; phone: string }

export type Plan = {
  /** The Monday, whatever day was asked for. */
  weekStart: string
  weekEnd: string
  today: string
  /** Always seven, Monday first. */
  days: { date: string; tasks: Task[]; flyers: PlannedFlyers[]; calls: PlannedCall[] }[]
  /** Not done, from before this week. */
  overdue: Task[]
  /** Call backs whose day was before this week. */
  overdueCalls: (PlannedCall & { callBackOn: string })[]
}
