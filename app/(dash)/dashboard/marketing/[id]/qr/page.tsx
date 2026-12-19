import { requireOperator } from '@/lib/auth/operator'
import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { loadCampaign } from '@/lib/marketing/service'
import { PrintButton } from '@/components/print-button'
import { EmptyState, LinkButton, PageHeader, PageShell } from '@/components/ui'

export const dynamic = 'force-dynamic'

/** One code for each school, for the printer. A parent who scans it is counted for that school. */
export default async function FlyerCodesPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOperator()
  const id = Number((await params).id)
  if (!Number.isSafeInteger(id) || id < 1) notFound()
  const detail = await loadCampaign(id)
  if (!detail) notFound()

  // SVG, so it stays sharp at whatever size the flyer prints it.
  const codes = await Promise.all(
    detail.assignments.filter((a) => a.status !== 'cancelled').map(async (a) => ({
      id: a.id, name: a.schoolName, place: a.schoolSubCity, link: a.flyerLink,
      src: `data:image/svg+xml;base64,${Buffer.from(
        await QRCode.toString(a.flyerLink, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }),
      ).toString('base64')}`,
    })),
  )

  return (
    <PageShell>
      <div className="print:hidden">
        <PageHeader
          back={{ href: `/dashboard/marketing/${id}`, label: detail.campaign.name }}
          title="QR codes for flyers"
          subtitle="Put each school's own code on the flyers for that school. When a parent scans it and asks for a tutor, the call is counted for that school."
          action={codes.length > 0 ? <PrintButton /> : undefined}
        />
      </div>
      {codes.length === 0 ? (
        <EmptyState action={<LinkButton href={`/dashboard/marketing/${id}/pick`} variant="next">Pick schools</LinkButton>}>
          Pick schools first. Each one then has its own code here.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 print:grid-cols-3">
          {codes.map((c) => (
            <li key={c.id} className="break-inside-avoid rounded-xl border border-neutral-200 bg-white p-3 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.src} alt={`QR code for ${c.name}`} className="mx-auto aspect-square w-full max-w-[12rem]" />
              <p className="break-words text-sm font-bold">{c.name}</p>
              {c.place && <p className="text-xs text-neutral-600">{c.place}</p>}
              <a href={c.src} download={`qr-${c.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.svg`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 print:hidden">
                Save picture
              </a>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  )
}
