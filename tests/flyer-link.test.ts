import { describe, expect, it } from 'vitest'
import { flyerConnectLink, flyerPayload, parseAdminPayload, parseFlyerPayload, parseParentPayload } from '@/lib/messaging/connect'
import { parseApplyPayload, START_PAYLOAD_MAX } from '@/lib/jobs/apply-link'
import { flyerDoneKeyboard } from '@/lib/bot/keyboards'

const token = 'a1b2c3d4'.repeat(6)

describe('the flyer worker link', () => {
  it('round-trips and fits in a start payload', () => {
    expect(parseFlyerPayload(flyerPayload(token))).toBe(token)
    expect(flyerPayload(token).length).toBeLessThanOrEqual(START_PAYLOAD_MAX)
    expect(flyerConnectLink('@misale', token)).toBe(`https://t.me/misale?start=flyer_${token}`)
  })

  it('refuses a guessable id or a damaged token', () => {
    for (const bad of ['flyer_1', 'flyer_', `flyer_${token}0`, `flyer_${token.slice(1)}`, `xflyer_${token}`, token, '', undefined, null]) {
      expect(parseFlyerPayload(bad), String(bad)).toBeNull()
    }
  })

  it('cannot be confused with the other links', () => {
    const p = flyerPayload(token)
    expect(parseApplyPayload(p)).toBeNull()
    expect(parseParentPayload(p)).toBeNull()
    expect(parseAdminPayload(p)).toBeNull()
    expect(parseFlyerPayload('job_1_2')).toBeNull()
  })

  it('has one button, which names its assignment', () => {
    expect(flyerDoneKeyboard(12).inline_keyboard.flat()).toEqual([
      { text: 'Done, send photo', callback_data: 'fly:12' },
    ])
  })
})
