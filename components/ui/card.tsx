import { buttonClass, type Size, type Variant } from './styles'
import Link from '@/components/link'
import { Icon } from '@/components/icon'

/** The white panel every section of the dashboard sits in. */
export function Card({
  children,
  className = '',
  tone = 'plain',
  id,
}: {
  children: React.ReactNode
  className?: string
  tone?: 'plain' | 'attention' | 'good' | 'alarm' | 'pending' | 'next'
  id?: string
}) {
  const tones = {
    plain: 'border-neutral-200 bg-white',
    attention: 'border-amber-300 bg-amber-50',
    good: 'border-green-200 bg-green-50',
    alarm: 'border-red-300 bg-red-50',
    pending: 'border-dashed border-field bg-white',
    /** The deep green one holds the next thing to do. One per screen. */
    next: 'border-brand-deep bg-brand-deep text-white',
  }
  return (
    <section id={id} className={`scroll-mt-4 overflow-hidden rounded-xl border ${tones[tone]} ${className}`}>
      {children}
    </section>
  )
}

/** A card's title row, with room for a count or a note on the right. */
export function CardHead({
  title,
  aside,
  tone = 'plain',
  className = '',
}: {
  title: React.ReactNode
  aside?: React.ReactNode
  tone?: 'plain' | 'attention' | 'alarm' | 'muted'
  className?: string
}) {
  const tones = {
    plain: 'text-ink',
    attention: 'text-amber-900',
    alarm: 'text-red-900',
    muted: 'text-neutral-500',
  }
  return (
    <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 ${className}`}>
      <h2 className={`text-base font-bold ${tones[tone]}`}>{title}</h2>
      {aside && <span className="text-xs text-neutral-500">{aside}</span>}
    </div>
  )
}

/** A list of rows inside a card, hairline-separated. */
export function Rows({ children }: { children: React.ReactNode }) {
  return <div className="divide-y divide-neutral-200">{children}</div>
}

/** Text on the left, its action on the right; on a phone the action goes under. */
export function Row({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 ${className}`}>{children}</div>
  )
}

/** A row whose whole surface is a link to a record. */
export function LinkRow({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 p-4 hover:bg-neutral-50 focus-visible:-outline-offset-2">
      <span className="flex min-w-0 grow flex-wrap items-center gap-x-4 gap-y-2">{children}</span>
      <Icon name="arrow" size={18} className="text-neutral-400" />
    </Link>
  )
}

/** A <Link> that looks like a button. */
export function LinkButton({
  href,
  children,
  variant = 'primary',
  size = 'md',
  className = '',
}: {
  href: string
  children: React.ReactNode
  variant?: Variant
  size?: Size
  className?: string
}) {
  return (
    <Link href={href} className={`${buttonClass(variant, size)} ${className}`}>
      {children}
    </Link>
  )
}
