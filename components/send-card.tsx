import { CopyBox } from '@/components/ui/copy-box'
import { describeCost } from '@/lib/messaging/sms'
import { smsQrDataUrl, smsUri } from '@/lib/messaging/qr'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { Button } from '@/components/ui/button'
import { buttonClass } from '@/components/ui/styles'
import { pushToMyPhone } from '@/app/(dash)/dashboard/actions'

/**
 * One message waiting to be sent, with four ways to get it out:
 * tap through on a phone, scan the QR from a laptop, push it to the
 * operator's own Telegram, or copy the text.
 */
export async function SendCard({
  phone,
  body,
  recipient = 'them',
  next = false,
}: {
  phone: string | null
  body: string
  recipient?: string
  /** This message is the next thing to do, so its button is the orange one. */
  next?: boolean
}) {
  const qr = phone ? await smsQrDataUrl(phone, body) : null

  // Only offer the push once the operator has linked their phone.
  const { data: linked, error } = await supabaseAdmin()
    .from('operators')
    .select('id')
    .not('telegram_id', 'is', null)
    .limit(1)
    .maybeSingle()

  return (
    <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <CopyBox text={body} label="Copy the message" />
        <p className="mt-1 text-xs text-neutral-500">{describeCost(body)}</p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {phone && (
            <a
              href={smsUri(phone, body)}
              className={buttonClass(next ? 'next' : 'primary', 'sm')}
            >
              Open in Messages
            </a>
          )}
          {linked && (
            <form action={pushToMyPhone}>
              <input type="hidden" name="body" value={body} />
              <input type="hidden" name="phone" value={phone ?? ''} />
              <input type="hidden" name="recipient" value={recipient} />
              <Button variant="secondary" size="sm" pendingLabel="Sending…">
                Send to my Telegram
              </Button>
            </form>
          )}
        </div>

        {error && <p className="mt-2 text-sm text-red-800">Could not check if your Telegram is linked. The other ways still work.</p>}

        {phone && (
          <details className="mt-2">
            <summary className="cursor-pointer py-2 text-xs text-neutral-500">The raw link</summary>
            <CopyBox text={smsUri(phone, body)} label="Copy the link" />
          </details>
        )}
      </div>

      {qr && (
        <figure className="m-0 hidden shrink-0 text-center sm:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qr}
            alt={`QR code that opens Messages to ${phone}`}
            width={110}
            height={110}
            className="rounded border border-neutral-200 bg-white p-1"
          />
          <figcaption className="mt-1 text-xs text-neutral-500">
            On a laptop?<br />Scan with your phone
          </figcaption>
        </figure>
      )}
    </div>
  )
}
