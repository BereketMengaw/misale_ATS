import { NextResponse } from 'next/server'
import { env } from '@/lib/env'
import { senderHash } from '@/lib/leads/sender'
import { isAllowedOrigin, MAX_BODY_BYTES, readWebsiteLead } from '@/lib/leads/website'
import { supabaseAdmin } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * The website's request form. Open to the internet, so it says nothing back
 * beyond `ok`: not what was wrong, and not whether a number is already known.
 *
 * The origin check keeps other websites out. It does not stop a script, which
 * can send any header it likes; the throttle in website_lead() is for that.
 */

function answer(status: number, origin: string | null): NextResponse {
  return NextResponse.json(
    { ok: status === 200 },
    { status, headers: { ...cors(origin), 'Cache-Control': 'no-store' } },
  )
}

function cors(origin: string | null): Record<string, string> {
  return isAllowedOrigin(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : { Vary: 'Origin' }
}

/** Stops reading at the limit, whatever Content-Length claimed. Null when it is too long. */
async function readLimited(req: Request): Promise<string | null> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return null
  if (!req.body) return ''

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function OPTIONS(req: Request) {
  const origin = req.headers.get('origin')
  if (!isAllowedOrigin(origin)) return new NextResponse(null, { status: 403, headers: cors(origin) })
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...cors(origin),
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin')
  if (!isAllowedOrigin(origin)) return answer(403, origin)
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return answer(415, origin)
  }

  try {
    const raw = await readLimited(req)
    if (raw === null) return answer(413, origin)

    const lead = readWebsiteLead(raw)
    if (lead.kind === 'robot') return answer(200, origin)
    if (lead.kind === 'invalid') return answer(400, origin)

    const { data, error } = await supabaseAdmin().rpc('website_lead', {
      p: { ...lead.row, ip_hash: senderHash(req.headers.get('x-forwarded-for'), env.supabaseSecretKey) },
    })
    if (error) throw new Error(error.message)
    return answer(data === 'ok' ? 200 : data === 'throttled' ? 429 : 400, origin)
  } catch (err) {
    console.error('website lead failed', err instanceof Error ? err.message : err)
    return answer(500, origin)
  }
}
