import { requireOperator } from '@/lib/auth/operator'
import Link from '@/components/link'
import { loadPlan } from '@/lib/plan/service'
import type { PlannedFlyers } from '@/lib/plan/types'
import { addDays } from '@/lib/plan/week'
import { readablePhone } from '@/components/phone'
import { dayLabel } from '@/components/day'
import { Icon } from '@/components/icon'
import { TaskForm } from '@/components/plan/task-form'
import { TaskTick } from '@/components/plan/task-tick'
import { Card, PageHeader, PageShell } from '@/components/ui'
import { buttonClass } from '@/components/ui/styles'

export const dynamic = 'force-dynamic'

type Work = { key: string; campaignId: number; worker: string; schools: number; done: number; unsent: number }

/** Ten schools for one worker is one line of his day, not ten. */
function byWorker(flyers: PlannedFlyers[]): Work[] {
  const lines = new Map<string, Work>()
  for (const f of flyers) {
    const key = `${f.campaignId}-${f.workerName}`
    const w = lines.get(key) ?? { key, campaignId: f.campaignId, worker: f.workerName, schools: 0, done: 0, unsent: 0 }
    w.schools += 1
    if (f.status === 'approved') w.done += 1
    if (f.status === 'planned') w.unsent += 1
    lines.set(key, w)
  }
  return [...lines.values()]
}

/** The week: his own tasks, and beside them the work the system already knows about. */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireOperator()
  const { week = '' } = await searchParams
  const plan = await loadPlan(week)

  const thisWeek = plan.today >= plan.weekStart && plan.today <= plan.weekEnd
  const open = plan.days.flatMap((d) => d.tasks).filter((t) => !t.done).length + plan.overdue.length

  return (
    <PageShell width="narrow">
      <PageHeader title="Plan" subtitle={`${dayLabel(plan.weekStart)} to ${dayLabel(plan.weekEnd)} · ${open === 0 ? 'no open tasks' : `${open} open task${open === 1 ? '' : 's'}`}`} />

      <nav aria-label="Week" className="grid grid-cols-3 gap-2">
        <Link href={`/dashboard/plan?week=${addDays(plan.weekStart, -7)}`} className={buttonClass('secondary', 'sm')}>Before</Link>
        <Link href="/dashboard/plan" aria-current={thisWeek ? 'page' : undefined} className={buttonClass(thisWeek ? 'primary' : 'secondary', 'sm')}>This week</Link>
        <Link href={`/dashboard/plan?week=${addDays(plan.weekStart, 7)}`} className={buttonClass('secondary', 'sm')}>Next</Link>
      </nav>

      <Card className="p-4 sm:p-5">
        <h2 className="mb-3 text-lg font-bold">Add a task</h2>
        <TaskForm key={plan.weekStart} day={thisWeek ? plan.today : plan.weekStart} />
      </Card>

      {(plan.overdue.length > 0 || plan.overdueCalls.length > 0) && (
        <section>
          <h2 className="mb-2 font-display text-xl font-bold">Left from before</h2>
          <Card className="divide-y divide-neutral-200">
            {plan.overdueCalls.map((l) => <CallLine key={l.leadId} id={l.leadId} who={l.name ?? readablePhone(l.phone)} note={dayLabel(l.callBackOn)} />)}
            {plan.overdue.map((t) => <TaskTick key={t.id} task={t} when={dayLabel(t.dueOn)} />)}
          </Card>
        </section>
      )}

      <ol className="space-y-4">
        {plan.days.map((d) => {
          const work = byWorker(d.flyers)
          const isToday = d.date === plan.today
          const empty = d.tasks.length === 0 && d.calls.length === 0 && work.length === 0
          return (
            <li key={d.date}>
              <h2 className={`mb-1.5 flex items-center gap-2 font-bold ${d.date < plan.today ? 'text-neutral-500' : ''}`}>
                {dayLabel(d.date)}
                {isToday && <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs text-white">Today</span>}
                {empty && <span className="text-sm font-normal text-neutral-500">Nothing planned</span>}
              </h2>
              {!empty && (
                <Card className={`divide-y divide-neutral-200 ${isToday ? '!border-ink' : ''}`}>
                  {d.calls.map((l) => <CallLine key={l.leadId} id={l.leadId} who={l.name ?? readablePhone(l.phone)} note={l.name ? readablePhone(l.phone) : ''} />)}
                  {work.map((w) => (
                    <PlanLink key={w.key} href={`/dashboard/marketing/${w.campaignId}`} icon="flyer"
                      title={`${w.worker} gives flyers at ${w.schools} school${w.schools === 1 ? '' : 's'}`}
                      note={[`${w.done} of ${w.schools} done`, w.unsent > 0 && `${w.unsent} not sent to them yet`].filter(Boolean).join(' · ')} />
                  ))}
                  {d.tasks.map((t) => <TaskTick key={t.id} task={t} />)}
                </Card>
              )}
            </li>
          )
        })}
      </ol>
    </PageShell>
  )
}

function CallLine({ id, who, note }: { id: number; who: string; note: string }) {
  return <PlanLink href={`/dashboard/leads/${id}`} icon="phone" title={`Call ${who} back`} note={note} />
}

/** Work the system knows about. It opens its own page; nobody ticks it by hand. */
function PlanLink({ href, icon, title, note }: { href: string; icon: 'phone' | 'flyer'; title: string; note: string }) {
  return (
    <Link href={href} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-neutral-50 focus-visible:-outline-offset-2">
      <Icon name={icon} size={22} className="text-neutral-600" />
      <span className="min-w-0 grow">
        <span className="block break-words text-sm font-semibold">{title}</span>
        {note && <span className="block text-xs text-neutral-600">{note}</span>}
      </span>
      <Icon name="arrow" size={18} className="text-neutral-500" />
    </Link>
  )
}
