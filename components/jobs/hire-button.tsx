import { hire } from '@/app/(dash)/dashboard/jobs/actions'
import { ActionForm } from '@/components/ui/action-form'
import { Button } from '@/components/ui/button'
import type { Size, Variant } from '@/components/ui/styles'
import { formatEtb, prepaymentCents } from '@/lib/money/commission'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { rateSuffix } from '@/lib/ui/labels'

type Row = {
  candidates: { full_name: string | null; chat_id: number | null } | null
  job_posts: {
    id: number; subject: string; grade: string; area: string; client_id: number | null
    rate_amount: number; rate_period: string; commission_percent: number
  }
}

/** Hiring messages everybody who applied, so the question before it says who gets what. */
export async function HireButton({ applicationId, variant, size = 'md' }: {
  applicationId: number; variant: Variant; size?: Size
}) {
  const db = supabaseAdmin()
  const { data } = await db
    .from('applications')
    .select('candidates(full_name, chat_id), job_posts!applications_job_post_id_fkey(id, subject, grade, area, client_id, rate_amount, rate_period, commission_percent)')
    .eq('id', applicationId).single<Row>().throwOnError()
  const job = data.job_posts
  const [{ count: others }, { count: posts }] = await Promise.all([
    db.from('applications').select('id', { count: 'exact', head: true })
      .eq('job_post_id', job.id).neq('id', applicationId).throwOnError(),
    db.from('post_publications').select('id', { count: 'exact', head: true })
      .eq('job_post_id', job.id).not('message_id', 'is', null).throwOnError(),
  ])

  const name = data.candidates?.full_name ?? 'this tutor'
  const first = name.split(' ')[0]
  const rateCents = Math.round(Number(job.rate_amount) * 100)
  const owed = prepaymentCents(rateCents, Number(job.commission_percent))
  // An hourly job is priced from its schedule, so the figure is not known here.
  const prepay = owed === 0 ? '' : job.rate_period === 'per_month' ? ` and asked for the ${formatEtb(owed)} ETB pre-payment` : ' and asked for the pre-payment'

  const question = [
    `Hire ${name} for ${job.subject}, ${job.grade}, ${job.area}, at ${formatEtb(rateCents)} ETB${rateSuffix(job.rate_period)}?`,
    '',
    data.candidates?.chat_id
      ? `- ${first} is told on Telegram${prepay}.`
      : `- ${first} is not on Telegram. Call them yourself.`,
    others ? `- ${others} other applicant${others === 1 ? ' is' : 's are'} told somebody else was chosen.` : '- Nobody else applied.',
    posts ? `- ${posts} channel post${posts === 1 ? '' : 's'} will say the job is filled.` : null,
    job.client_id ? "- The parent's introduction goes to Messages to send. You send it." : '- No parent is saved yet. Add the parent after this.',
    '',
    'Telegram messages cannot be unsent.',
  ].filter((l) => l !== null).join('\n')

  return (
    <ActionForm action={hire} fields={{ id: job.id, applicationId }} keep>
      <Button variant={variant} size={size} pendingLabel="Hiring…" confirm={question}>Hire {first}</Button>
    </ActionForm>
  )
}
