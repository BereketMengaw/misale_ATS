'use client'

import { FormMessage, useKeptForm } from './form'

export type ActionState = { error?: string; ok?: string }

/**
 * A form whose server action can refuse, and say so.
 *
 * Plain `<form action={serverAction}>` throws the result away, so an action
 * that declined to do anything looked exactly like one that worked — which is
 * how "Ask top 1" could leave the button sitting there with no explanation.
 */
export function ActionForm({
  action,
  fields,
  children,
  className = '',
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>
  /** Hidden inputs the action needs, as name → value. */
  fields: Record<string, string | number>
  children: React.ReactNode
  className?: string
}) {
  const { state, form } = useKeptForm(action, {} as ActionState)

  return (
    <form {...form} className={className}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <FormMessage state={state} className="mt-2" />
    </form>
  )
}
