import { supabaseAdmin } from '@/lib/supabase/admin'
import { introductionAm } from '@/lib/messaging/parent'
import { parentLinkFor } from '@/lib/messaging/parent-link'
import { unlinkParent } from '../../leads/actions'
import { addParent } from '../actions'
import { ParentForm } from '@/components/leads/parent-form'
import { SendCard } from '@/components/send-card'
import { ActionForm, Badge, Field, LoadError, TextInput } from '@/components/ui'
import { Button } from '@/components/ui/button'

export type JobForIntro = {
  id: number
  subject: string
  grade: string
  area: string
  days_per_week: number
  status: string
  hired_application_id: number | null
}

export type Client = {
  id: number
  full_name: string
  phone: string | null
  telegram_id: number | null
} | null

/**
 * The parent paying for the lessons. Needed before a hire can be introduced to
 * anyone, and needed again for an invoice.
 */
export async function ClientPanel({
  job,
  client,
  contactsReleased = false,
  unbilled = false,
}: {
  job: JobForIntro
  client: Client
  /** The placement has already handed the numbers over, whatever the rule says. */
  contactsReleased?: boolean
  /** The job has a parent and its placement does not, so nobody is billed. */
  unbilled?: boolean
}) {
  const db = supabaseAdmin()

  // One tap by the parent, and every message after it is automatic and free.
  let connectLink: string | null = null
  let linkFailed = false
  if (client && !client.telegram_id) {
    try {
      connectLink = await parentLinkFor(client.id)
    } catch (err) {
      // The rest of the panel is worth having without the link.
      linkFailed = true
      console.error('no connect link for this parent', err instanceof Error ? err.message : err)
    }
  }

  // Once hired, this panel's job is to hand over the introduction to send.
  let intro: string | null = null
  let introFailed = false
  let tutorName: string | null = null

  if (job.status === 'closed_filled' && job.hired_application_id) {
    const [{ data: app, error: appError }, { data: setting, error: ruleError }] = await Promise.all([
      db.from('applications').select('candidates(full_name, phone)').eq('id', job.hired_application_id).maybeSingle(),
      db.from('settings').select('value').eq('key', 'contact_release').maybeSingle(),
    ])
    const tutor = app?.candidates as unknown as { full_name: string | null; phone: string | null } | null
    const rule = (setting?.value as { rule?: string } | null)?.rule
    const release = rule === 'on_hire' || rule === 'never' ? rule : 'after_first_payment'

    // Never a guess at the rule: it decides whether the family gets the tutor's number.
    introFailed = Boolean(appError || ruleError)
    if (tutor && !introFailed) {
      tutorName = tutor.full_name
      // Once the placement has released contacts, withholding the number here
      // would hand the parent a worse message than the one already sent.
      intro = introductionAm(
        tutor.full_name ?? 'አስተማሪዎ',
        tutor.phone,
        { subject: job.subject, grade: job.grade, area: job.area, daysPerWeek: job.days_per_week },
        release === 'on_hire' || contactsReleased,
      )
    }
  }

  return (
    <div className="space-y-3">
      {client ? (
        <>
          <p className="flex flex-wrap items-center gap-2 text-sm text-neutral-600">
            <span className="font-semibold text-neutral-900">{client.full_name}</span>
            {client.phone && <span>{client.phone}</span>}
            {client.telegram_id ? <Badge tone="green">On Telegram</Badge> : <Badge>SMS only</Badge>}
          </p>

          {unbilled && (
            <div className="rounded-md border border-red-300 bg-red-50 p-3">
              <p className="mb-2 text-sm font-semibold text-red-900">This family is not being billed. The placement has no parent on it.</p>
              <ActionForm action={addParent} fields={{ id: job.id }}>
                <Button variant="next" pendingLabel="Saving…">Add {client.full_name} to the placement</Button>
              </ActionForm>
            </div>
          )}

          <details>
            <summary className="min-h-11 py-2.5 text-sm underline underline-offset-4">Correct the name or phone</summary>
            <ParentForm clientId={client.id} name={client.full_name} phone={client.phone} />
          </details>

          {client.telegram_id && (
            <details>
              <summary className="min-h-11 py-2.5 text-sm underline underline-offset-4">Unlink their Telegram</summary>
              <p className="mb-2 text-sm text-neutral-600">For when they change phones, or the wrong person opened the link.</p>
              <ActionForm action={unlinkParent} fields={{ clientId: client.id }}>
                <Button
                  variant="secondary" pendingLabel="Unlinking…"
                  confirm={`Unlink ${client.full_name} from Telegram? The bot stops messaging that Telegram account. Their messages wait on Today for you to send by SMS, until they open a new link.`}
                >
                  Unlink Telegram
                </Button>
              </ActionForm>
            </details>
          )}

          {linkFailed && <LoadError what={`the Telegram link for ${client.full_name}`} />}

          {connectLink && (
            <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-sm font-semibold">Put them on Telegram</p>
              <p className="mt-0.5 text-xs text-neutral-500">
                Send this link once. After they tap it, every invoice and receipt reaches them
                automatically &mdash; no SMS to send, and no 70-character limit.
              </p>
              <SendCard
                phone={client.phone}
                recipient={client.full_name}
                body={`ሚሳሌ፦ መልእክቶችን በቴሌግራም ለመቀበል ይህን ይጫኑ፦ ${connectLink}`}
              />
            </div>
          )}
        </>
      ) : (
        <ActionForm action={addParent} fields={{ id: job.id }} className="space-y-3">
          <p className="text-xs text-neutral-500">
            Add the parent before hiring &mdash; the introduction has to go to somebody.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Parent's name">
              <TextInput name="clientName" placeholder="Full name" required />
            </Field>
            <Field label="Phone">
              <TextInput name="clientPhone" placeholder="09…" inputMode="tel" />
            </Field>
          </div>
          <Button variant="secondary" size="sm" pendingLabel="Saving…">
            Save parent
          </Button>
        </ActionForm>
      )}

      {introFailed && <LoadError what="the introduction to send" />}

      {intro && (
        <div className="rounded-md border border-green-200 bg-green-50 p-3">
          <p className="text-sm font-semibold text-green-900">
            Send this to {client?.full_name ?? 'the parent'}
          </p>
          <p className="mt-0.5 text-xs text-green-800">
            {tutorName} has already been told. This is the half only you can send.
          </p>
          <SendCard phone={client?.phone ?? null} body={intro} recipient={client?.full_name ?? 'the parent'} />
        </div>
      )}
    </div>
  )
}
