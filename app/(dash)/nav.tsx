'use client'

import Link from '@/components/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from '@/components/icon'

type Item = { href: string; label: string; exact?: boolean; icon?: IconName }

const TODAY: Item = { href: '/dashboard', label: 'Today', exact: true, icon: 'today' }
const LEADS: Item = { href: '/dashboard/leads', label: 'Leads', icon: 'phone' }
const JOBS: Item = { href: '/dashboard/jobs', label: 'Jobs', icon: 'job' }
const TUTORS: Item = { href: '/dashboard/people', label: 'Tutors' }
const MARKETING: Item = { href: '/dashboard/marketing', label: 'Marketing', icon: 'flyer' }
const MONEY: Item = { href: '/dashboard/money', label: 'Money' }

const MORE: Item[] = [
  { href: '/dashboard/plan', label: 'Plan' },
  { href: '/dashboard/inbox', label: 'Inbox' },
  { href: '/dashboard/jobs?phase=filled', label: 'Placements' },
  { href: '/dashboard/people?tab=parents', label: 'Parents' },
  { href: '/dashboard/settings', label: 'Settings' },
]

const isActive = (item: Item, pathname: string) =>
  item.exact ? pathname === item.href : pathname.startsWith(item.href)

/**
 * The same places twice: across the top on a laptop, and along the bottom of a
 * phone, where a thumb is. Seven words do not fit under one thumb, so the phone
 * shows four and puts Tutors and Money first under More.
 *
 * Today carries a count so pending work is visible from every screen. Only
 * Today carries one, and the message record deliberately never will: a number
 * there would say people are waiting to be answered, which is the arrangement
 * this whole system exists to avoid.
 */
export function TopNav({ waiting }: { waiting: number }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
      {[TODAY, LEADS, JOBS, TUTORS, MARKETING, MONEY].map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item, pathname)} waiting={waiting} place="top" />
      ))}
      <MoreMenu items={MORE} active={MORE.some((i) => isActive(i, pathname))} place="top" />
    </nav>
  )
}

export function BottomNav({ waiting, account }: { waiting: number; account: React.ReactNode }) {
  const pathname = usePathname()
  const under = [TUTORS, MONEY, ...MORE]
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-ink px-1 pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      {[TODAY, LEADS, JOBS, MARKETING].map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item, pathname)} waiting={waiting} place="bottom" />
      ))}
      <MoreMenu items={under} active={under.some((i) => isActive(i, pathname))} place="bottom" footer={account} />
    </nav>
  )
}

function MoreMenu({ items, active, place, footer }: {
  items: Item[]; active: boolean; place: 'top' | 'bottom'; footer?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const id = `more-${place}`
  return (
    <div ref={box} className={place === 'top' ? 'relative' : 'contents'}>
      <button
        ref={button} type="button" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={place === 'top' ? topClass(active || open) : bottomClass(active || open)}
      >
        {place === 'bottom' && <Icon name={open ? 'close' : 'more'} />}
        More
      </button>
      {open && (
        <div
          id={id}
          className={`rounded-xl bg-white p-2 text-ink shadow-xl ring-1 ring-neutral-200 ${
            place === 'top' ? 'absolute right-0 top-12 z-40 w-52' : 'absolute inset-x-2 bottom-full mb-2'
          }`}
        >
          <ul className={place === 'bottom' ? 'grid grid-cols-2 gap-1' : ''}>
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center rounded-md px-3 font-semibold hover:bg-neutral-100"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          {footer && <div className="mt-2 border-t border-neutral-200 px-3 pt-1">{footer}</div>}
        </div>
      )}
    </div>
  )
}

const FOCUS = 'focus-visible:outline-paper'

const topClass = (on: boolean) =>
  `${FOCUS} flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors ${
    on ? 'bg-paper text-ink' : 'text-neutral-200 hover:bg-neutral-700'
  }`

const bottomClass = (on: boolean) =>
  `${FOCUS} relative my-1.5 flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-md text-xs font-semibold ${
    on ? 'bg-paper text-ink' : 'text-neutral-200'
  }`

function NavLink({ item, active, waiting, place }: {
  item: Item; active: boolean; waiting: number; place: 'top' | 'bottom'
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={place === 'top' ? topClass(active) : bottomClass(active)}
    >
      {place === 'bottom' && item.icon && <Icon name={item.icon} />}
      {item.label}
      {item.label === 'Today' && waiting > 0 && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums ${
            active ? 'bg-ink text-paper' : 'bg-paper text-ink'
          } ${place === 'bottom' ? 'absolute right-2 top-1 ring-2 ring-ink' : ''}`}
        >
          {waiting}
          <span className="sr-only"> waiting</span>
        </span>
      )}
    </Link>
  )
}
