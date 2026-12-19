import { TabsNav } from './tabs-nav'
import Link from '@/components/link'
import { Icon } from '@/components/icon'

/** The title block at the top of every page. One shape, everywhere. */
export function PageHeader({
  title,
  subtitle,
  back,
  aside,
  action,
}: {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** { href, label } for a detail page's way out. */
  back?: { href: string; label: string }
  /** A status pill, sat against the title. */
  aside?: React.ReactNode
  /** The page's one primary action. */
  action?: React.ReactNode
}) {
  return (
    <div>
      {back && (
        <Link
          href={back.href}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 pr-3 text-sm font-medium text-neutral-600 hover:text-ink"
        >
          <Icon name="arrow" size={18} className="rotate-180" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="break-words font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">
              {title}
            </h1>
            {aside}
          </div>
          {subtitle && <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>}
        </div>
        {action}
      </div>
    </div>
  )
}

/** The heading above a group of rows. */
export function GroupLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold text-neutral-600">{children}</h2>
}

/**
 * An empty list. Always says what would put something here, and offers the
 * action when there is one — a dead end is a bug.
 */
export function EmptyState({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-field bg-white px-5 py-8 text-center">
      <p className="max-w-md text-sm text-neutral-600">{children}</p>
      {action}
    </div>
  )
}

/** A failed query. Shown, never swallowed. */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="break-words rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
      {children}
    </p>
  )
}

/**
 * The page's own column. Lists and tables get room; detail pages and forms
 * stay narrow enough to read. The shell no longer decides this for everyone.
 */
export function PageShell({
  width = 'wide',
  children,
}: {
  width?: 'wide' | 'narrow'
  children: React.ReactNode
}) {
  return (
    <div className={`mx-auto w-full space-y-6 ${width === 'wide' ? 'max-w-[1120px]' : 'max-w-[760px]'}`}>
      {children}
    </div>
  )
}

/**
 * Switches between views of one page. Scrolls sideways inside itself when a
 * phone is too narrow, so the page never does.
 */
export function Tabs({ items, label }: {
  label: string
  items: { href: string; label: string; active: boolean; count?: number | null; urgent?: boolean }[]
}) {
  return (
    <TabsNav label={label} active={items.find((t) => t.active)?.href}>
      <ul className="flex w-max gap-2 py-1">
        {items.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.active ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors sm:min-h-10 ${
                t.active ? 'border-brand bg-brand text-white' : 'border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              {t.label}
              {t.count !== undefined && t.count !== null && (
                <span
                  className={`tabular-nums ${
                    t.urgent && t.count > 0 ? 'rounded-full bg-amber-100 px-1.5 text-amber-900' : 'font-normal'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </TabsNav>
  )
}

/** One part of a page that could not be read. Never an empty state: "none" and "not known" are different answers. */
export function LoadError({ what }: { what: string }) {
  return (
    <ErrorNote>
      <span className="block">Could not load {what}. Nothing is lost.</span>
      {/* An empty address is this page again, filters and tab included. */}
      <a href="" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Try again</a>
    </ErrorNote>
  )
}
