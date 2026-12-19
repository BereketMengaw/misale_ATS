'use client'

import Link from 'next/link'
import {
  generateInvoices, queueAllInvoices, type GenerateState, type QueueAllState,
} from '@/app/(dash)/dashboard/money/actions'
import { Button } from '@/components/ui/button'
import { FormMessage, useKeptForm } from '@/components/ui/form'
import { inputClass, type Size, type Variant } from '@/components/ui/styles'

type Item = { key: number; href: string; name: string; reason: string }

/** Every one by name with its reason, because "3 skipped" is not something he can act on. */
export function Problems({ title, items }: { title: string; items: Item[] }) {
  if (items.length === 0) return null
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-left text-sm text-amber-900">
      <p className="font-semibold">{title}</p>
      <ul className="mt-1 divide-y divide-amber-200">
        {items.map((i) => (
          <li key={i.key} className="py-1.5">
            <Link href={i.href} className="font-semibold underline underline-offset-4">{i.name}</Link>
            <span className="block">{i.reason[0]?.toUpperCase()}{i.reason.slice(1)}.</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Makes one month's drafts. With `fixed`, the month is already decided and only the button shows. */
export function GenerateForm({ period, fixed = false, variant = 'primary', size = 'md' }: {
  period: string; fixed?: boolean; variant?: Variant; size?: Size
}) {
  const { state, form } = useKeptForm(generateInvoices, {} as GenerateState)
  const skipped = (state.skipped ?? []).filter((s) => s.code !== 'already-made')
  const jobItem = (s: { placementId: number; jobId: number; job: string; reason: string }) =>
    ({ key: s.placementId, href: `/dashboard/jobs/${s.jobId}`, name: s.job, reason: s.reason })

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
      <Problems title="Not billed" items={skipped.map(jobItem)} />
      <Problems title="Check before you send" items={(state.flagged ?? []).map(jobItem)} />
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
