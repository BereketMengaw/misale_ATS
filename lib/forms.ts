import { z } from 'zod'
import { isDay } from '@/lib/plan/week'

/**
 * Form fields shared by the agency desk's actions. PURE.
 *
 * `normalizeFormData` turns a blank input into null and leaves an input that
 * was not on the form out altogether, so `optional` means "leave it alone" and
 * `nullable` means "clear it".
 */

export const id = z.coerce
  .number({ invalid_type_error: 'Missing id' }).int('Missing id').positive('Missing id')

export const optionalId = id.nullable().optional()

export const text = (max: number) =>
  z.string().trim().max(max, `At most ${max} characters`).nullable().optional()

export const day = z
  .string({ required_error: 'Pick a date', invalid_type_error: 'Pick a date' })
  .refine(isDay, 'Use a real date, as YYYY-MM-DD')

/** A checkbox. Put a hidden input with 0 before it, or unticking sends nothing. */
export const flag = z
  .enum(['0', '1', 'on', 'true', 'false'])
  .transform((v) => v === '1' || v === 'on' || v === 'true')

/** The first problem, in words an operator can act on. */
export function firstProblem(error: z.ZodError): string {
  const issue = error.issues[0]
  const field = String(issue.path[0] ?? '')
    .replace(/Id$/, '')
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
  if (!field) return issue.message
  return `${field[0].toUpperCase()}${field.slice(1)}: ${issue.message}`
}

/** Drops what was not on the form, so an update touches only what was. */
export function present<T extends Record<string, unknown>>(row: T): Partial<T> {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as Partial<T>
}

/** A list of options as the tuple z.enum wants. */
export function valuesOf<V extends string>(options: readonly { value: V }[]): [V, ...V[]] {
  return options.map((o) => o.value) as [V, ...V[]]
}
