import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Api, GrammyError, HttpError } from 'grammy'
import { describe, expect, it, vi } from 'vitest'
import { notReachedSentence } from '@/lib/action-state'
import { addTimeouts } from '@/lib/bot/timeouts'
import { publicationReason, publicationState, type PublicationRow } from '@/lib/telegram/publication-state'
import { whyNotSent } from '@/lib/telegram/send'

// React only has this inside Next.
vi.mock('react', async (original) => ({ ...(await original<object>()), cache: (f: unknown) => f }))

const now = new Date('2026-12-19T10:00:00Z')
const row = (extra: Partial<PublicationRow> = {}): PublicationRow =>
  ({ method: 'bot', message_id: null, posted_at: null, sending_at: null, error: null, ...extra })
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString()

describe('where a channel post stands', () => {
  it.each([
    ['posted', row({ message_id: 5 })],
    ['posted', row({ posted_at: ago(1), error: 'could not edit it' })],
    ['posted', row({ method: 'manual', posted_at: ago(1) })],
    ['by-hand', row({ method: 'manual' })],
    ['sending', row({ sending_at: ago(5) })],
    ['unknown', row({ sending_at: ago(5), error: 'no answer' })],
    ['unknown', row({ sending_at: ago(90) })],
    ['unknown', row({ error: "Network request for 'sendMessage' failed!" })],
    ['failed', row({ error: 'Bad Request: chat not found' })],
    ['failed', row()],
  ])('%s', (state, p) => expect(publicationState(p, now)).toBe(state))

  it('explains only what is wrong', () => {
    expect(publicationReason(row({ message_id: 5, error: 'x' }), 'posted')).toBeNull()
    expect(publicationReason(row(), 'failed')).toBe('It was never sent.')
  })
})

describe('why a message was not sent', () => {
  const refused = (error_code: number, description: string) =>
    new GrammyError('x', { ok: false, error_code, description }, 'sendMessage', {})
  it('knows what Telegram refused, and what never left', () => {
    expect(whyNotSent(refused(403, 'Forbidden: bot was blocked by the user')))
      .toEqual({ ok: false, arrived: 'no', reason: 'blocked the bot' })
    expect(whyNotSent(new HttpError('x', Object.assign(new Error(), { code: 'ECONNREFUSED' }))).arrived).toBe('no')
  })
  it('never guesses when there was no answer', () => {
    for (const err of [refused(502, 'Bad Gateway'), new HttpError('x', new Error('socket hang up')), new Error('?')]) {
      expect(whyNotSent(err).arrived).toBe('unknown')
    }
  })
  it('names people', () => {
    expect(notReachedSentence([])).toBe('')
    expect(notReachedSentence([{ name: 'Abel', reason: 'blocked the bot' }])).toBe('Could not reach Abel (blocked the bot).')
  })
})

describe('the real Telegram client', () => {
  it('stops waiting for a server that never answers', async () => {
    const server = createServer(() => {}).listen(0, '127.0.0.1')
    await new Promise((r) => server.once('listening', r))
    try {
      const api = new Api('1:FAKE', { apiRoot: `http://127.0.0.1:${(server.address() as AddressInfo).port}` })
      addTimeouts(api)
      const start = performance.now()
      await expect(api.getMe()).rejects.toThrow(HttpError)
      expect(performance.now() - start).toBeLessThan(3_000)
      expect(whyNotSent(await api.getMe().catch((e) => e)).arrived).toBe('unknown')
    } finally {
      server.closeAllConnections()
      server.close()
    }
  }, 10_000)
})
