'use client'

import Link from '@/components/link'
import { useRouter } from 'next/navigation'
import { startTransition, useEffect } from 'react'
import { buttonClass } from '@/components/ui/styles'

/** A page that could not load. Usually the connection, so the first offer is to try again. */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter()
  useEffect(() => { console.error(error) }, [error])

  return (
    <div role="alert" className="mx-auto max-w-[560px] rounded-xl border border-neutral-200 bg-white px-5 py-10 text-center">
      <h1 className="font-display text-2xl font-bold">This page did not load</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-600">
        Check your internet, then try again. If you had just saved something, look before you save it a second time.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {/* reset() alone redraws the same failure: the data is fetched on the server. */}
        <button type="button" onClick={() => startTransition(() => { router.refresh(); reset() })} className={buttonClass('next')}>Try again</button>
        <Link href="/dashboard" className={buttonClass('secondary')}>Go to Today</Link>
      </div>
      {error.digest && <p className="mt-5 text-xs text-neutral-600">Error code {error.digest}</p>}
    </div>
  )
}
