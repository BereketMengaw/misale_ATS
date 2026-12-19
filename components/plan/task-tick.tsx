'use client'

import { toggleTask } from '@/app/(dash)/dashboard/plan/actions'
import { Icon } from '@/components/icon'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { TASK_KINDS, type Task } from '@/lib/plan/types'

/** The whole line is the tick, so it can be hit without aiming. */
export function TaskTick({ task, when }: { task: Task; when?: string }) {
  const { state, form, pending } = useKeptForm(toggleTask, {})
  const kind = TASK_KINDS.find((k) => k.value === task.kind)?.label
  return (
    <form {...form}>
      <input type="hidden" name="taskId" value={task.id} />
      <input type="hidden" name="done" value={task.done ? 0 : 1} />
      <button
        role="checkbox" aria-checked={task.done} disabled={pending}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-neutral-50 focus-visible:-outline-offset-2 disabled:opacity-60"
      >
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${task.done ? 'border-green-700 bg-green-700 text-white' : 'border-field bg-white'}`}>
          {task.done && <Icon name="check" size={16} />}
        </span>
        <span className="min-w-0 grow">
          <span className={`block break-words text-sm font-semibold ${task.done ? 'font-normal text-neutral-500 line-through' : ''}`}>{task.title}</span>
          <span className="block text-xs text-neutral-600">
            {kind}{when && ` · ${when}`}{task.late && <span className="font-semibold text-red-700"> · late</span>}
          </span>
        </span>
      </button>
      <FormMessage state={state} className="mx-4 mb-2" />
    </form>
  )
}
