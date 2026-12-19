'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import type { ActionState } from '@/components/ui/action-form'
import { currentOperator, NOT_OPERATOR } from '@/lib/auth/operator'
import { day, firstProblem, flag, id } from '@/lib/forms'
import { normalizeFormData } from '@/lib/jobs/fields'
import { supabaseAdmin } from '@/lib/supabase/admin'

function refresh(): void {
  revalidatePath('/dashboard/plan')
  revalidatePath('/dashboard')
}

const taskSchema = z.object({
  title: z
    .string({ required_error: 'Write the task', invalid_type_error: 'Write the task' })
    .trim().min(2, 'Too short').max(200),
  dueOn: day,
  kind: z.enum(['marketing', 'leads', 'hiring', 'money', 'other']).nullable().optional(),
})

export async function addTask(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = taskSchema.safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }
  const v = parsed.data

  const { error } = await supabaseAdmin()
    .from('tasks').insert({ title: v.title, due_on: v.dueOn, kind: v.kind ?? 'other' })
  if (error) return { error: error.message }

  refresh()
  return { ok: 'Added.' }
}

/**
 * Sends the state wanted, not "the other one", so a double tap does not undo
 * itself. `done` is 1 or 0.
 */
export async function toggleTask(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await currentOperator())) return NOT_OPERATOR
  const parsed = z.object({ taskId: id, done: flag }).safeParse(normalizeFormData(formData))
  if (!parsed.success) return { error: firstProblem(parsed.error) }

  const { data, error } = await supabaseAdmin()
    .from('tasks')
    .update({ done_at: parsed.data.done ? new Date().toISOString() : null })
    .eq('id', parsed.data.taskId)
    .select('id')
    .maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'That task was not found.' }

  refresh()
  return {}
}
