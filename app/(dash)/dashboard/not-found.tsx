import { LinkButton } from '@/components/ui'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[560px] rounded-xl border border-neutral-200 bg-white px-5 py-10 text-center">
      <h1 className="font-display text-2xl font-bold">That page is not here</h1>
      <p className="mb-5 mt-2 text-sm text-neutral-600">The link may be old, or the record was removed.</p>
      <LinkButton href="/dashboard">Go to Today</LinkButton>
    </div>
  )
}
