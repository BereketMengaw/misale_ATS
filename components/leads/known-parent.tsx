import Link from '@/components/link'
import type { KnownParent } from '@/lib/leads/types'

/** So a second child's call does not sound like a stranger's. */
export function KnownParentNote({ parent }: { parent: KnownParent }) {
  return (
    <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <p>
        <span className="font-semibold">Already a parent: {parent.name}.</span>{' '}
        {[parent.area, parent.onTelegram && 'on Telegram'].filter(Boolean).join(' · ')}
      </p>
      <p className="mt-0.5">A new job is added to the same parent.</p>
      {parent.jobs.length > 0 && (
        <ul className="mt-1">
          {parent.jobs.slice(0, 4).map((j) => (
            <li key={j.id}>
              <Link href={`/dashboard/jobs/${j.id}`} target="_blank" className="inline-flex min-h-9 items-center underline underline-offset-4">{j.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
