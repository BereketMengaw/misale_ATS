'use client'

import NextLink, { useLinkStatus } from 'next/link'
import type { ComponentProps } from 'react'

/**
 * A link that shows at once that the tap was taken, by a bar at the top of the
 * screen until the next page is there.
 *
 * It does the job a loading.tsx would do. There must be no loading.tsx, and no
 * <Suspense> around a whole page, under app/(dash): each puts the page inside a
 * Suspense boundary, and the React inside Next 15.5 can then lose the refresh
 * that follows a server action. The work is done, but the button says
 * "Saving…" until he leaves the page.
 */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink {...props}>
      {children}
      <Opening />
    </NextLink>
  )
}

function Opening() {
  const { pending } = useLinkStatus()
  if (!pending) return null
  return <span role="status" className="link-opening"><span className="sr-only">Opening…</span></span>
}
