'use client'

import { useEffect, useRef } from 'react'

/** A row wider than a phone scrolls sideways, so it opens with the tab he is on in view. */
export function TabsNav({ label, active, children }: { label: string; active: string | undefined; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = ref.current
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    // Only sideways: scrollIntoView would also move the page.
    if (nav && tab) nav.scrollLeft += tab.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - tab.offsetWidth) / 2
  }, [active])
  return <nav ref={ref} aria-label={label} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">{children}</nav>
}
