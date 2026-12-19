import type { UserFromGetMe } from 'grammy/types'
import { env } from '@/lib/env'
import { supabaseAdmin } from '@/lib/supabase/admin'

/**
 * Who the bot is, as Telegram last said. Best effort in both directions: losing
 * it only costs one question to Telegram.
 */
const KEY = 'bot_info'

export async function rememberedBot(): Promise<UserFromGetMe | null> {
  const { data, error } = await supabaseAdmin().from('settings').select('value').eq('key', KEY).maybeSingle()
  if (error) return null
  const info = (data?.value ?? null) as UserFromGetMe | null
  // A token starts with its bot's id, so another bot's details are never used.
  return info && info.username && env.telegramBotToken.startsWith(`${info.id}:`) ? info : null
}

export async function rememberBot(info: UserFromGetMe): Promise<void> {
  const { error } = await supabaseAdmin().from('settings').upsert({ key: KEY, value: info })
  if (error) console.error('could not remember the bot', error.message)
}
