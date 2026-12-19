import { requireOperator } from '@/lib/auth/operator'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/rows'
import type { AssignmentStatus } from '@/lib/marketing/types'
import type { Plan, PlannedCall, Task, TaskKind } from './types'
import { addDays, addisToday, isDay, weekStartOf } from './week'

type TaskRow = { id: number; title: string; due_on: string; kind: TaskKind; done_at: string | null }

type FlyerRow = {
  id: number; campaign_id: number; planned_on: string; status: AssignmentStatus
  schools: { name: string }; flyer_workers: { full_name: string }
}
type CallRow = { id: number; parent_name: string | null; phone: string; call_back_on: string }

/** One week of tasks, and whatever was left from before it. Any day in the week will do. */
export async function loadPlan(weekStart: string): Promise<Plan> {
  await requireOperator()

  const today = addisToday()
  // It comes from the address bar, so nonsense means this week.
  const start = weekStartOf(isDay(weekStart) ? weekStart : today)
  const end = addDays(start, 6)

  const db = supabaseAdmin()
  const [rows, flyers, calls] = await Promise.all([allRows<TaskRow>((from, to) =>
    db
      .from('tasks')
      .select('id, title, due_on, kind, done_at')
      .lte('due_on', end)
      .or(`due_on.gte.${start},done_at.is.null`)
      .order('due_on').order('id')
      .range(from, to)),
    allRows<FlyerRow>((from, to) =>
      db
        .from('flyer_assignments')
        .select('id, campaign_id, planned_on, status, schools(name), flyer_workers(full_name)')
        .gte('planned_on', start).lte('planned_on', end).neq('status', 'cancelled')
        .order('planned_on').order('id').range(from, to)),
    allRows<CallRow>((from, to) =>
      db
        .from('leads').select('id, parent_name, phone, call_back_on')
        .eq('status', 'call_back').lte('call_back_on', end)
        .order('call_back_on').order('id').range(from, to)),
  ])

  const toCall = (c: CallRow): PlannedCall => ({ leadId: c.id, name: c.parent_name, phone: c.phone })

  const tasks: Task[] = rows.map((t) => ({
    id: t.id, title: t.title, dueOn: t.due_on, kind: t.kind,
    done: t.done_at !== null, late: t.done_at === null && t.due_on < today,
  }))

  return {
    weekStart: start,
    weekEnd: end,
    today,
    days: Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((date) => ({
      date,
      tasks: tasks.filter((t) => t.dueOn === date),
      flyers: flyers.filter((f) => f.planned_on === date).map((f) => ({
        assignmentId: f.id, campaignId: f.campaign_id, schoolName: f.schools.name,
        workerName: f.flyer_workers.full_name, status: f.status,
      })),
      calls: calls.filter((c) => c.call_back_on === date).map(toCall),
    })),
    overdue: tasks.filter((t) => t.dueOn < start),
    overdueCalls: calls.filter((c) => c.call_back_on < start).map((c) => ({ ...toCall(c), callBackOn: c.call_back_on })),
  }
}
