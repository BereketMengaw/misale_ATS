/**
 * Shown the moment a link is tapped, so the tap is never met with nothing
 * while the page's queries run.
 */
export default function Loading() {
  return (
    <div className="mx-auto max-w-[1120px] animate-pulse" role="status">
      <span className="sr-only">Loading</span>
      <div className="h-9 w-40 rounded-md bg-neutral-200" />
      <div className="mt-3 h-4 w-64 max-w-full rounded bg-neutral-200" />
      <div className="mt-6 h-32 rounded-xl bg-neutral-200" />
      <div className="mt-6 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-2 p-4">
            <div className="h-4 w-3/5 rounded bg-neutral-200" />
            <div className="h-3 w-2/5 rounded bg-neutral-100" />
          </div>
        ))}
      </div>
    </div>
  )
}
