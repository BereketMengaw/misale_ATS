import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Supabase pauses a free project that nobody queries for a while, and a paused
 * project takes the bot and the dashboard down with it. It happened in December
 * 2026. Vercel calls this once a day (vercel.json) so there is always a query.
 *
 * It reads one key and returns no data, so it needs no secret. It never sends
 * anything to anybody. It also clears website request counts older than a day,
 * which otherwise wait for the next request.
 */
export async function GET() {
  const { error } = await supabaseAdmin().from('settings').select('key').limit(1)
  if (error) console.error('keepalive failed', error.message)

  const { error: oldError } = await supabaseAdmin()
    .from('lead_requests').delete().lt('created_at', new Date(Date.now() - 86_400_000).toISOString())
  if (oldError) console.error('could not clear old website requests', oldError.message)

  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 })
}
