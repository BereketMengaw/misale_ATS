import type { ActionState } from '@/components/ui/action-form'

/** What an action hands back beyond its sentence. PURE. */

/** `reason` finishes "could not reach them: …". */
export type NotReached = { name: string; reason: string }

/** An action that messages people. Who got it, and who did not. */
export type ReachState = ActionState & { reached?: string[]; notReached?: NotReached[] }

/** An action that made a row. */
export type CreatedState = ActionState & { id?: number }

/** "Could not reach Abel (blocked the bot), Sara (has not opened the bot)." Empty for nobody. */
export function notReachedSentence(people: NotReached[]): string {
  if (people.length === 0) return ''
  return `Could not reach ${people.map((p) => `${p.name} (${p.reason})`).join(', ')}.`
}
