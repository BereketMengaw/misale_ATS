'use client'

import { useCallback, useState } from 'react'
import { askAgain } from '@/app/(dash)/dashboard/jobs/actions'
import type { ReachState } from '@/lib/action-state'
import { ActionForm, type ActionState } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import { Problems } from '@/components/ui/problems'
import { ShowResult, type Result } from '@/components/ui/show-result'

/**
 * The last result, above the bottom bar. Most rows disappear once their work is
 * done and take their message with them. This sits in the layout, so it outlives
 * the refresh, and stays while he opens the jobs it lists.
 */
export function ResultsProvider({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState<{ n: number; result: Result } | null>(null)
  const [open, setOpen] = useState(true)
  const show = useCallback((result: Result) => {
    if (!result.ok && !result.error) return
    setShown((last) => ({ n: (last?.n ?? 0) + 1, result }))
    setOpen(true)
  }, [])

  const result = shown?.result
  const lists = (result?.lists ?? []).filter((l) => l.items.length > 0)
  const more = lists.length > 0

  return (
    <ShowResult.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-3 lg:bottom-4 lg:left-60">
        {result && (
          <section
            key={shown.n}
            aria-label="What happened"
            className={`pointer-events-auto mx-auto max-h-[55vh] max-w-xl overflow-y-auto rounded-xl border-2 bg-white p-3 pl-4 text-sm shadow-lg ${result.error ? 'border-red-700' : 'border-green-700'}`}
          >
            <div className="flex items-start gap-3">
              <p className={`min-w-0 grow whitespace-pre-line break-words py-2.5 font-semibold ${result.error ? 'text-red-800' : 'text-green-900'}`}>
                {result.error ?? result.ok}
              </p>
              <button type="button" onClick={() => setShown(null)} className="min-h-11 shrink-0 px-2 font-semibold underline underline-offset-4">Close</button>
            </div>
            {more && (
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 font-semibold underline underline-offset-4">
                {open ? 'Hide the list' : 'Show the list'}
              </button>
            )}
            {more && open && (
              // Opening one job folds the list, so the page under it can be read.
              <div className="space-y-2" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setOpen(false) }}>
                {lists.map((l) => <Problems key={l.title} {...l} />)}
              </div>
            )}
            {result.askAgain && (
              <ActionForm action={askAgainFor(result.askAgain.names)} fields={{ id: result.askAgain.jobId }} keep askAgainJob={result.askAgain.jobId} className="pb-1">
                <AskAgainButton names={result.askAgain.names} />
              </ActionForm>
            )}
          </section>
        )}
      </div>
    </ShowResult.Provider>
  )
}

/** When it says "wait a few seconds" nobody was tried, so the same people stay on offer. */
const askAgainFor = (names: string[]) => async (prev: ActionState, data: FormData): Promise<ReachState> => {
  const result = await askAgain(prev, data)
  return result.error && !result.notReached
    ? { ...result, notReached: names.map((name) => ({ name, reason: '' })) }
    : result
}

/** Goes inside a form on `askAgain`. */
export function AskAgainButton({ names }: { names: string[] }) {
  return (
    <Button
      variant="secondary" size="sm" pendingLabel="Asking…"
      confirm={`Ask ${names.join(', ')} again? Nobody else is messaged. If Telegram was only slow the first time, they may get the message twice.`}
    >
      Ask {names.length === 1 ? names[0] : `these ${names.length}`} again
    </Button>
  )
}
