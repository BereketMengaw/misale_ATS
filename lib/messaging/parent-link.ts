import { randomBytes } from 'node:crypto'
import { requireOperator } from '@/lib/auth/operator'
import { botUsername } from '@/lib/bot/bot'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { parentConnectLink } from './connect'

/**
 * The link to give one parent. Null when they are already on Telegram: there is
 * nothing to connect until the operator unlinks them.
 */
export async function parentLinkFor(clientId: number): Promise<string | null> {
  await requireOperator()
  const db = supabaseAdmin()

  // Only while it has none, so two pages open at once show the same link.
  await db
    .from('clients')
    .update({ connect_token: randomBytes(24).toString('hex') })
    .eq('id', clientId)
    .is('connect_token', null)
    .is('telegram_id', null)
    .throwOnError()

  const { data: client } = await db
    .from('clients').select('connect_token, telegram_id').eq('id', clientId).maybeSingle().throwOnError()
  if (!client?.connect_token || client.telegram_id !== null) return null

  const username = await botUsername()
  if (!username) throw new Error('The bot name is not known, because Telegram could not be reached.')
  return parentConnectLink(username, client.connect_token)
}
