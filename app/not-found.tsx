import { LinkButton } from '@/components/ui/card'

/** An address that matches no page at all. Nothing here loads data: anybody can reach it. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-[560px] rounded-xl border border-neutral-200 bg-white px-5 py-10 text-center">
        <h1 className="font-display text-2xl font-bold">That page is not here</h1>
        <p className="mx-auto mb-5 mt-2 max-w-sm text-sm text-neutral-600">The link may be old.</p>
        <LinkButton href="/dashboard" variant="primary">Go to Today</LinkButton>
      </div>
    </main>
  )
}
