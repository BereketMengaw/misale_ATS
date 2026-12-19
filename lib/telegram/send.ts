import { GrammyError, HttpError, type Api } from 'grammy'
import { getBot } from '@/lib/bot/bot'

/**
 * One message to one chat, and the truth about it. `arrived: 'unknown'` means
 * Telegram never answered: the message may be there.
 */
export type NotSent = { ok: false; reason: string; arrived: 'no' | 'unknown' }
export type Sent = { ok: true; messageId: number } | NotSent

const UNREACHABLE = 'Telegram could not be reached'

/** Errors from before a connection existed. Nothing was sent. */
const NEVER_CONNECTED = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH']

export function whyNotSent(err: unknown): NotSent {
  if (err instanceof GrammyError && err.error_code < 500) {
    const said = err.description
    const reason =
      /blocked by the user/i.test(said) ? 'blocked the bot'
      : /deactivated/i.test(said) ? 'deleted their Telegram account'
      : `Telegram refused it: ${said}`
    return { ok: false, arrived: 'no', reason }
  }
  const inner = err instanceof HttpError ? err.error : err
  const { code, cause } = (inner ?? {}) as { code?: string; cause?: { code?: string } }
  if (NEVER_CONNECTED.includes(code ?? cause?.code ?? '')) {
    return { ok: false, arrived: 'no', reason: UNREACHABLE }
  }
  return { ok: false, arrived: 'unknown', reason: 'Telegram did not answer, so it may not have arrived' }
}

export async function send(
  chatId: number | null,
  text: string,
  options?: Parameters<Api['sendMessage']>[2],
): Promise<Sent> {
  if (!chatId) return { ok: false, arrived: 'no', reason: 'has not opened the bot' }

  let bot
  try {
    bot = await getBot()
  } catch (err) {
    console.error('the bot could not start', err instanceof Error ? err.message : err)
    return { ok: false, arrived: 'no', reason: UNREACHABLE }
  }

  try {
    const message = await bot.api.sendMessage(chatId, text, options)
    return { ok: true, messageId: message.message_id }
  } catch (err) {
    console.error('message not sent', err instanceof GrammyError ? err.description : err)
    return whyNotSent(err)
  }
}
