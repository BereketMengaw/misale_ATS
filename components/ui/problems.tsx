import Link from '@/components/link'

export type Problem = { key: number; href: string; name: string; reason: string }

/** Every one by name with its reason, because "3 skipped" is not something he can act on. */
export function Problems({ title, items }: { title: string; items: Problem[] }) {
  if (items.length === 0) return null
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-left text-sm text-amber-900">
      <p className="font-semibold">{title}</p>
      <ul className="mt-1 divide-y divide-amber-200">
        {items.map((i) => (
          <li key={i.key} className="py-1.5">
            <Link href={i.href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{i.name}</Link>
            <span className="block">{i.reason[0]?.toUpperCase()}{i.reason.slice(1)}.</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
