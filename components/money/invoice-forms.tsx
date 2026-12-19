'use client'

import {
  generateInvoices, queueAllInvoices, type GenerateState, type QueueAllState,
} from '@/app/(dash)/dashboard/money/actions'
import { Button } from '@/components/ui/button'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { Problems } from '@/components/ui/problems'
import { useShowResult } from '@/components/ui/show-result'
import { inputClass, type Size, type Variant } from '@/components/ui/styles'

const jobItem = (s: { placementId: number; jobId: number; job: string; reason: string }) =>
  ({ key: s.placementId, href: `/dashboard/jobs/${s.jobId}`, name: s.job, reason: s.reason })

const listsOf = (state: GenerateState) => [
  { title: 'Not billed', items: (state.skipped ?? []).filter((s) => s.code !== 'already-made').map(jobItem) },
  { title: 'Check before you send', items: (state.flagged ?? []).map(jobItem) },
]

/**
 * Makes one month's drafts. With `fixed`, as on Today, the month is already
 * decided, only the button shows, and the answer outlives the row.
 */
export function GenerateForm({ period, fixed = false, variant = 'primary', size = 'md' }: {
  period: string; fixed?: boolean; variant?: Variant; size?: Size
}) {
  const show = useShowResult()
  const { state, form } = useKeptForm(async (prev: GenerateState, data: FormData) => {
    const result = await generateInvoices(prev, data)
    // The lists leave these out, so the count has to explain them.
    const made = (result.skipped ?? []).filter((s) => s.code === 'already-made').length
    if (result.ok && made > 0) result.ok += `. ${made} of those skipped already ${made === 1 ? 'has its' : 'have their'} invoice.`
    if (!fixed) return result
    show({ ok: result.ok, error: result.error, lists: listsOf(result) })
    return {}
  }, {} as GenerateState)

  return (
    <form {...form} className="w-full space-y-2 sm:w-auto sm:max-w-md">
      <div className="flex flex-wrap items-center gap-2">
        {fixed
          ? <input type="hidden" name="period" value={period} />
          : <input name="period" type="month" aria-label="Month to invoice" defaultValue={period} required className={`${inputClass} !w-auto grow`} />}
        <Button variant={variant} size={size} pendingLabel="Making…">Make invoices</Button>
      </div>
      {!fixed && <p className="text-xs text-neutral-600">One for each running placement. Doing it twice changes nothing.</p>}
      <FormMessage state={state} />
      {listsOf(state).map((l) => <Problems key={l.title} {...l} />)}
    </form>
  )
}

export function QueueAllForm({ count }: { count: number }) {
  const { state, form } = useKeptForm(queueAllInvoices, {} as QueueAllState)
  return (
    <form {...form} className={count > 0 || state.ok || state.error ? 'mb-4 space-y-2' : ''}>
      {count > 0 && (
        <>
          <Button
            variant="next" pendingLabel="Sending…"
            confirm={`Send ${count} draft invoice${count === 1 ? '' : 's'}? Families on Telegram get their bill now, and that cannot be unsent. The rest wait on Today for you to send by SMS.`}
          >
            Send all {count} draft{count === 1 ? '' : 's'}
          </Button>
          <p className="text-xs text-neutral-600">Families on Telegram get it at once. The others go to Messages to send on Today.</p>
        </>
      )}
      <FormMessage state={state} />
      <Problems
        title="Left for you to check"
        items={(state.left ?? []).map((l) => ({ key: l.invoiceId, href: `#invoice-${l.invoiceId}`, name: l.reference, reason: l.reason }))}
      />
    </form>
  )
}
