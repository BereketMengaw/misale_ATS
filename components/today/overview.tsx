import Link from '@/components/link'
import { Icon, type IconName } from '@/components/icon'
import { dayLabel } from '@/components/day'
import { Badge, Card, EmptyState, LinkButton, LoadError, Table, Td, Th, Thead, Tr } from '@/components/ui'
import { applicationLabel } from '@/lib/ui/labels'
import type { Slice } from '@/lib/dashboard/charts'
import type { Overview as Data } from '@/lib/dashboard/overview'
import { CommissionChart } from './commission-chart'

/**
 * Chart colours, checked for colour blindness in this order. The order belongs
 * to the thing drawn, and every one has its name and number written beside it.
 */
const STAGE = ['#12965a', '#e0a100', '#2f7fd6', '#d64545']
const AREA = ['#12965a', '#8a5cf0', '#e0a100', '#0b8fc4', '#d64545']

const CARD = {
  violet: 'border-[#e2cffb] bg-pastel-violet [&_svg]:text-[#8a3fe0]',
  sky: 'border-[#c3e4fa] bg-pastel-sky [&_svg]:text-[#1583c4]',
  peach: 'border-[#fbd3bf] bg-pastel-peach [&_svg]:text-[#d95f1e]',
  mint: 'border-[#c0efcd] bg-pastel-mint [&_svg]:text-green-600',
}

/** One big number in a coloured card, and a way to the page behind it. */
export function NumberCard({ href, label, value, icon, colour }: {
  href: string; label: string; value: string; icon: IconName; colour: keyof typeof CARD
}) {
  return (
    <Link href={href} className={`flex min-h-24 items-end justify-between gap-2 rounded-xl border p-4 transition-shadow hover:shadow-md sm:p-5 ${CARD[colour]}`}>
      <span className="min-w-0 self-start">
        <span className="block text-sm font-medium text-neutral-700">{label}</span>
        <span className="mt-1 block break-words text-xl font-bold tabular-nums sm:text-2xl">{value}</span>
      </span>
      <Icon name={icon} size={32} className="hidden sm:block" />
    </Link>
  )
}

/** How the agency is going. Nothing here needs doing, so it sits under what does. */
export function Overview({ data }: { data: Data }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title="Commission paid" note="Last 12 months">
        {data.commission ? <CommissionChart points={data.commission} /> : <LoadError what="the commission" />}
      </Panel>
      <Panel title="Jobs by stage" note="All jobs">
        {data.jobs ? <Ring slices={data.jobs} /> : <LoadError what="the jobs" />}
      </Panel>
      <Panel title="Latest applicants" note={<Link href="/dashboard/jobs" className="underline underline-offset-4">All jobs</Link>}>
        {!data.recent ? <LoadError what="the applicants" /> : data.recent.length === 0 ? (
          <EmptyState action={<LinkButton href="/dashboard/jobs" variant="secondary">Go to Jobs</LinkButton>}>
            Nobody has applied yet. Tutors who tap Apply on a post show up here.
          </EmptyState>
        ) : (
          <Table>
            <Thead><Th>Tutor</Th><Th>Job</Th><Th>Area</Th><Th>Applied</Th><Th>Status</Th></Thead>
            <tbody className="block lg:table-row-group">
              {data.recent.map((a) => {
                const status = applicationLabel(a.status)
                return (
                  <Tr key={a.id}>
                    <Td lead><Link href={`/dashboard/people/${a.candidateId}`} className="underline-offset-4 hover:underline">{a.name}</Link></Td>
                    <Td label="Job"><Link href={`/dashboard/jobs/${a.jobId}`} className="underline-offset-4 hover:underline">{a.job}</Link></Td>
                    <Td label="Area" className="text-neutral-600">{a.area}</Td>
                    <Td label="Applied" className="text-neutral-600">{dayLabel(a.appliedOn)}</Td>
                    <Td label="Status"><Badge tone={status.tone}>{status.label}</Badge></Td>
                  </Tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Panel>
      <Panel title="Tutors by area" note="Top 5">
        {data.areas ? <AreaBars {...data.areas} /> : <LoadError what="the tutors" />}
      </Panel>
    </div>
  )
}

function Panel({ title, note, children }: { title: string; note: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="h-full p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{title}</h2>
        <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">{note}</span>
      </div>
      {children}
    </Card>
  )
}

function Ring({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((t, s) => t + s.count, 0)
  if (total === 0) return <p className="py-8 text-center text-sm text-neutral-600">No jobs yet.</p>
  const R = 64
  const around = 2 * Math.PI * R
  // The gap is only there to part two colours; a ring of one colour has none.
  const gap = slices.filter((s) => s.count > 0).length > 1 ? 4 : 0
  let before = 0
  return (
    <>
      <svg viewBox="0 0 160 160" className="mx-auto w-full max-w-[13rem]" aria-hidden="true">
        <g transform="rotate(-90 80 80)">
          {slices.map((s, i) => {
            const length = (s.count / total) * around
            const start = before
            before += length
            return s.count === 0 ? null : (
              <circle
                key={s.label} cx="80" cy="80" r={R} fill="none" stroke={STAGE[i]} strokeWidth="17"
                strokeDasharray={`${Math.max(1, length - gap)} ${around}`} strokeDashoffset={-start}
              >
                <title>{`${s.label}: ${s.count}`}</title>
              </circle>
            )
          })}
        </g>
        <text x="80" y="82" textAnchor="middle" className="fill-ink text-[28px] font-bold">{total}</text>
        <text x="80" y="100" textAnchor="middle" className="fill-neutral-600 text-[12px]">{total === 1 ? 'job' : 'jobs'}</text>
      </svg>
      <ul className="mt-4 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-1">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: STAGE[i] }} />
            <span className="grow">{s.label}</span>
            <span className="font-semibold tabular-nums">{s.count}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function AreaBars({ top, known, unknown }: { top: Slice[]; known: number; unknown: number }) {
  if (top.length === 0) return <p className="py-8 text-center text-sm text-neutral-600">No tutor has given an area yet.</p>
  const most = top[0].count
  return (
    <>
      <p className="text-2xl font-bold tabular-nums">{known.toLocaleString('en-US')}</p>
      <p className="text-sm text-neutral-600">
        tutors gave their area{unknown > 0 && `, ${unknown.toLocaleString('en-US')} did not`}
      </p>
      <ul className="mt-5 space-y-4">
        {top.map((a, i) => (
          <li key={a.label}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="font-medium">{a.label}</span>
              <span className="font-semibold tabular-nums">{a.count}</span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-neutral-100">
              <div className="h-full rounded-r" style={{ width: `${(a.count / most) * 100}%`, background: AREA[i] }} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
