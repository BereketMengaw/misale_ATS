import { requireOperator } from '@/lib/auth/operator'
import { getBot } from './bot'
import { rememberBot } from './identity'

export type BotHealth =
  | { ok: true; username: string; webhookUrl: string; pending: number; lastError?: string }
  | { ok: false; error: string }

/** What the dashboard needs to tell the operator whether the bot is live. */
export async function botHealth(): Promise<BotHealth> {
  await requireOperator()
  try {
    const bot = await getBot()
    const [info, me] = await Promise.all([bot.api.getWebhookInfo(), bot.api.getMe()])
    // The one place a new name in BotFather is noticed.
    if (me.username !== bot.botInfo.username) {
      bot.botInfo = me
      await rememberBot(me)
    }
    return {
      ok: true,
      username: bot.botInfo.username,
      webhookUrl: info.url || '(not set)',
      pending: info.pending_update_count,
      lastError: info.last_error_message,
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
