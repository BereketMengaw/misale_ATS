'use client'

import Link from '@/components/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from '@/components/icon'

type Item = { href: string; label: string; exact?: boolean; icon?: IconName }

const TODAY: Item = { href: '/dashboard', label: 'Today', exact: true, icon: 'today' }
const LEADS: Item = { href: '/dashboard/leads', label: 'Leads', icon: 'phone' }
const JOBS: Item = { href: '/dashboard/jobs', label: 'Jobs', icon: 'job' }
const PLACEMENTS: Item = { href: '/dashboard/jobs?phase=filled', label: 'Placements', icon: 'placed' }
const TUTORS: Item = { href: '/dashboard/people', label: 'Tutors', icon: 'tutors' }
const PARENTS: Item = { href: '/dashboard/people?tab=parents', label: 'Parents', icon: 'parents' }
const MARKETING: Item = { href: '/dashboard/marketing', label: 'Marketing', icon: 'flyer' }
const MONEY: Item = { href: '/dashboard/money', label: 'Money', icon: 'money' }
const PLAN: Item = { href: '/dashboard/plan', label: 'Plan', icon: 'plan' }
const INBOX: Item = { href: '/dashboard/inbox', label: 'Inbox', icon: 'inbox' }
const SETTINGS: Item = { href: '/dashboard/settings', label: 'Settings', icon: 'settings' }

const SIDE = [TODAY, LEADS, JOBS, PLACEMENTS, TUTORS, PARENTS, MARKETING, MONEY, PLAN, INBOX]
const THUMB = [TODAY, LEADS, JOBS, MARKETING]
const UNDER_MORE = [TUTORS, MONEY, PLAN, INBOX, PLACEMENTS, PARENTS, SETTINGS]

/** The place he is in. Placements and Parents are views of Jobs and Tutors, so the address after the ? decides. */
function useActive(): (item: Item) => boolean {
  const pathname = usePathname()
  const params = useSearchParams()
  const matches = (item: Item) => {
    const [path, query] = item.href.split('?')
    if (item.exact ? pathname !== path : !pathname.startsWith(path)) return false
    return !query || (pathname === path && [...new URLSearchParams(query)].every(([k, v]) => params.get(k) === v))
  }
  const view = [PLACEMENTS, PARENTS].find(matches)
  return (item) => (view && view.href.startsWith(`${item.href}?`) ? false : matches(item))
}

/**
 * The same places twice: down the side on a laptop, and along the bottom of a
 * phone, where a thumb is. Ten words do not fit under one thumb, so the phone
 * shows four and puts Tutors and Money first under More.
 *
 * Today carries a count so pending work is visible from every screen. Only
 * Today carries one, and the message record deliberately never will: a number
 * there would say people are waiting to be answered, which is the arrangement
 * this whole system exists to avoid.
 */
export function SideNav({ waiting, signOut }: { waiting: number; signOut: React.ReactNode }) {
  const isActive = useActive()
  return (
    <nav aria-label="Main" className="flex min-h-0 grow flex-col gap-1 overflow-y-auto px-3 py-4">
      {SIDE.map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item)} waiting={waiting} place="side" />
      ))}
      <div className="mt-auto space-y-1 pt-6">
        <NavLink item={SETTINGS} active={isActive(SETTINGS)} waiting={waiting} place="side" />
        {signOut}
      </div>
    </nav>
  )
}

export function BottomNav({ waiting, account }: { waiting: number; account: React.ReactNode }) {
  const isActive = useActive()
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-neutral-200 bg-white px-1 pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      {THUMB.map((item) => (
        <NavLink key={item.href} item={item} active={isActive(item)} waiting={waiting} place="bottom" />
      ))}
      <MoreMenu items={UNDER_MORE} active={UNDER_MORE.some(isActive)} footer={account} />
    </nav>
  )
}

function MoreMenu({ items, active, footer }: { items: Item[]; active: boolean; footer: React.ReactNode }) {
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

  const id = 'more-menu'
  return (
    <div ref={box} className="contents">
      <button
        ref={button} type="button" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={bottomClass(active || open)}
      >
        <Icon name={open ? 'close' : 'more'} />
        More
      </button>
      {open && (
        <div
          id={id}
          className="absolute inset-x-2 bottom-full mb-2 rounded-xl bg-white p-2 text-ink shadow-xl ring-1 ring-neutral-200"
        >
          <ul className="grid grid-cols-2 gap-1">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold hover:bg-neutral-100"
                >
                  {item.icon && <Icon name={item.icon} />}
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-2 border-t border-neutral-200 px-3 pt-1">{footer}</div>
        </div>
      )}
    </div>
  )
}

const sideClass = (on: boolean) =>
  `flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors ${
    on ? 'bg-brand text-white' : 'text-neutral-700 hover:bg-green-50 hover:text-ink'
  }`

const bottomClass = (on: boolean) =>
  `relative my-1.5 flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-md text-xs font-semibold ${
    on ? 'bg-brand text-white' : 'text-neutral-600'
  }`

function NavLink({ item, active, waiting, place }: {
  item: Item; active: boolean; waiting: number; place: 'side' | 'bottom'
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={place === 'side' ? sideClass(active) : bottomClass(active)}
    >
      {item.icon && <Icon name={item.icon} />}
      {item.label}
      {item.label === 'Today' && waiting > 0 && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums ${
            active ? 'bg-white text-brand-dark' : 'bg-brand text-white'
          } ${place === 'bottom' ? 'absolute right-2 top-1 ring-2 ring-white' : 'ml-auto'}`}
        >
          {waiting}
          <span className="sr-only"> waiting</span>
        </span>
      )}
    </Link>
  )
}
